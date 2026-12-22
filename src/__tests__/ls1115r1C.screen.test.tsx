/**
 * LS-1115 r1, the C findings (growth-project-mobile#1115), one red case each at 72d98a43:
 * C1: two old names that share a row show and save each other's weight (sessionQuality.ts:45).
 * C2: Weighted Pull Up and Weighted Dip open as body weight; Weighted Push Up asks for its weight (bodyWeight.ts:13).
 * C3: answers about outside ids that the build before this one kept are still there after the update (queryClient.ts).
 */
import React from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { routineToSessionExercises } from '../utils/workout/workoutLogging';

jest.mock('../config/featureFlags', () => ({ featureFlags: { romanChat: false } }));
jest.mock('../utils/date', () => ({ ...jest.requireActual('../utils/date'), getTodayString: () => '2026-12-22' }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'member-list', role: 'student', coach_id: 'coach-fixture' }) }));
jest.mock('../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../components/coachless/JoinCoachState', () => ({ useClientNeedsCoach: () => false }));
let mockParams: Record<string, unknown> = {};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), setParams: jest.fn(), getParent: () => undefined,
    addListener: () => () => undefined,
  }),
  useRoute: () => ({ params: mockParams }),
  useFocusEffect: () => undefined,
}));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, useFonts: () => [true] }));
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));
const mockLoadSession = jest.fn();
jest.mock('../storage/activeWorkoutSession', () => ({
  loadActiveWorkoutSession: (...a: unknown[]) => mockLoadSession(...a),
  saveActiveWorkoutSession: jest.fn(async () => undefined),
  clearActiveWorkoutSession: jest.fn(async () => undefined),
}));
jest.mock('../components/tutorial/TutorialTarget', () => ({
  __esModule: true, default: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../components/HapticPressable', () => ({ __esModule: true, default: jest.requireActual('react-native').Pressable }));
jest.mock('../components/share/ShareSheet', () => ({ __esModule: true, default: () => null, ShareLink: () => null }));
const mockCreate = jest.fn();
const mockCreateRoutine = jest.fn();
jest.mock('../hooks/useApi', () => ({
  useCreateWorkout: () => ({
    isPending: false,
    mutate: async (payload: unknown, options: { onSuccess: (value: unknown) => void }) => options.onSuccess(await mockCreate(payload)),
  }),
  useRoutines: () => ({ data: undefined }),
  useCreateRoutine: () => ({ mutate: mockCreateRoutine, isPending: false }),
  useUpdateRoutine: () => ({ mutate: jest.fn(), isPending: false }),
  useDeleteRoutine: () => ({ mutate: jest.fn() }),
}));
jest.mock('../api/workoutBuilderApi', () => ({ workoutBuilderApi: { completeMyAssignment: jest.fn(async () => ({})) } }));
const mockPlans: unknown[] = [];
jest.mock('../hooks/useWorkoutBuilder', () => ({
  useMyWorkoutAssignments: () => ({ data: mockPlans, isLoading: false, isError: false, refetch: jest.fn(), isRefetching: false }),
}));
jest.mock('../offline', () => ({
  queueWorkout: jest.fn(async () => ({ id: 'queued-list', alreadySynced: false })),
  settleQueuedWorkout: jest.fn(async () => undefined), releaseQueuedWorkout: jest.fn(), triggerSync: jest.fn(async () => undefined),
}));
let mockHistory: unknown[] = [];
const mockOffline = () => Promise.reject(Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }));
const mockGet = mockOffline;
jest.mock('../services/api', () => ({
  __esModule: true,
  // No connection: every read of the server fails.
  default: { get: () => mockGet() },
  workoutApi: { getAll: jest.fn(async () => ({ data: mockHistory })) },
}));
// The phone's database file, as an install from before this change left it.
jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: async () => ({
    execAsync: async () => undefined,
    getAllAsync: async () => [
      { id: 'ex_1', name: 'Push-Ups', muscle: 'chest', equipment: 'bodyweight', imageUrl: null },
      { id: 'ex_2', name: 'Barbell Squat', muscle: 'legs', equipment: 'barbell', imageUrl: null },
    ],
  }),
}));

import ActiveWorkoutScreen from '../screens/client/ActiveWorkoutScreen';
import { createIdentityPersistence, persisterKeyForUser } from '../services/queryClient';

let qc: QueryClient;
beforeEach(() => {
  jest.clearAllMocks();
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  mockLoadSession.mockResolvedValue(null);
  mockCreate.mockResolvedValue({ id: 'saved-list' });
  mockHistory = [];
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(async () => {
  await cleanup();
  qc.clear();
  jest.restoreAllMocks();
});
const open = (screen: React.ReactElement) => render(<QueryClientProvider client={qc}>{screen}</QueryClientProvider>);
type View = Awaited<ReturnType<typeof open>>;
const press = (view: View, target: Parameters<typeof fireEvent.press>[0]) => act(async () => { fireEvent.press(target); });

async function finish(view: View) {
  await press(view, view.getByLabelText('Finish workout'));
  const confirm = (Alert.alert as jest.Mock).mock.calls.find((args) => args[0] === 'Finish workout?');
  await act(async () => { await confirm[2].find((b: { text: string }) => b.text === 'Finish').onPress(); });
  await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
  return mockCreate.mock.calls[0][0].exercises as Array<Record<string, unknown>>;
}




const ex = (exercise_name: string, weight: number) => ({
  exercise_name, muscle_group: 'arms', sets_completed: 3, weight_per_set: [weight, weight, weight], reps_per_set: [10, 10, 10],
});

it('C1: Rope Pushdown shows and saves its own last weight, not Tricep Pushdown\'s', async () => {
  mockHistory = [{ id: 'last', exercises: [ex('Tricep Pushdown', 60), ex('Rope Pushdown', 35)] }];
  const exercises = routineToSessionExercises({ id: 'routine-7', name: 'Arms', exercises: ['Rope Pushdown', 'Tricep Pushdown'].map((exercise_name) => ({
    exercise_name, muscle_group: 'arms', default_sets: 3, default_reps: 10, default_rest_seconds: 60, catalog_exercise_id: null,
  })) });
  mockParams = { routineId: 'routine-7', routineName: 'Arms', exercises: JSON.stringify(exercises) };
  const view = await open(<ActiveWorkoutScreen />);
  await waitFor(() => expect(view.getByLabelText(/^Use previous set 1/)).toBeTruthy());
  await press(view, view.getByTestId('set-done-0-0'));
  expect(await finish(view)).toEqual([expect.objectContaining({ exercise_name: 'Rope Pushdown', weight_per_set: [35] })]);
});

it.each(['Weighted Push Up', 'Weighted Pull Up', 'Weighted Dip'])('C2: %s asks for its weight', async (name) => {
  mockParams = { routineName: 'Quick Workout', exercises: '[]' };
  const view = await open(<ActiveWorkoutScreen />);
  await press(view, view.getByText('Add exercise'));
  await fireEvent.changeText(await view.findByPlaceholderText('Search exercises...'), name);
  await press(view, view.getByText(name));
  await waitFor(() => expect(view.getByTestId('set-weight-0-0')).toBeTruthy());
  expect(view.queryAllByText('BW \u00d7 10')).toHaveLength(0);
});

it('C3: an outside answer the last build kept is gone after the update', async () => {
  const at = Date.now() - 60000;
  const queryKey = ['exercises', 'by-id', '0025'];
  await AsyncStorage.setItem(persisterKeyForUser('member-update'), JSON.stringify({ timestamp: at, buster: 'tgp-rq-v3-names', clientState: { mutations: [], queries: [{
    queryKey, queryHash: JSON.stringify(queryKey), state: { data: { id: '0025', name: 'an outside name', gifUrl: 'https://outside.example.com/0025.gif', instructions: ['an outside text'] },
      dataUpdateCount: 1, dataUpdatedAt: at, error: null, errorUpdateCount: 0, errorUpdatedAt: 0, fetchFailureCount: 0, fetchFailureReason: null, fetchMeta: null, isInvalidated: false, status: 'success', fetchStatus: 'idle' },
  }] } }));
  const client = new QueryClient();
  const phone = createIdentityPersistence('member-update', { client });
  await phone.restore();
  const left = client.getQueryData(queryKey);
  phone.retire();
  client.clear();
  expect(left).toBeUndefined();
});
