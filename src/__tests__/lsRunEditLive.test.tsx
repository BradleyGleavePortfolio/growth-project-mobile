// LS 1419, red at 76f688251: on a server that does not know duration_seconds and distance_meters, a saved workout with a run
// in it can not be corrected in Edit workout. The queue leaves the fields out on a 400 (updateWorkoutOnce); this page does not use it.
import React from 'react';
import { Alert } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockGoBack = jest.fn();
let mockRouteParams: Record<string, unknown> = {};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: mockGoBack }),
  useRoute: () => ({ params: mockRouteParams }),
  useFocusEffect: () => undefined,
}));
const mockPut = jest.fn();
jest.mock('../services/api', () => ({ __esModule: true, default: { put: (...a: unknown[]) => mockPut(...a) }, workoutApi: { update: (id: string, b: unknown) => mockPut(`/workouts/${id}`, b) } }));
jest.mock('../ui/haptics/haptics.service', () => ({
  HapticService: { selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), heavyImpact: jest.fn(), warning: jest.fn(), error: jest.fn(), success: jest.fn() },
}));
import WorkoutHistoryEditScreen from '../screens/client/WorkoutHistoryEditScreen';

/** The server of today (3e876faf): any field it does not know is a 400 that names it. */
const KNOWN = ['exercise_name', 'muscle_group', 'sets_completed', 'reps_per_set', 'weight_per_set', 'rpe', 'notes', 'video_url', 'exercise_external_id', 'plan_assignment_id', 'plan_order'];
const live = async (_url: string, b: { exercises: object[] }) => {
  const message = b.exercises.flatMap((e, i) => Object.keys(JSON.parse(JSON.stringify(e))).filter((k) => !KNOWN.includes(k)).map((k) => `exercises.${i}.property ${k} should not exist`));
  if (message.length) throw Object.assign(new Error('400'), { isAxiosError: true, response: { status: 400, data: { statusCode: 400, message, error: 'Bad Request' } } });
  return { data: {} };
};
let client: QueryClient;
beforeEach(() => {
  jest.clearAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  mockPut.mockImplementation(live);
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(async () => { await cleanup(); client.clear(); jest.restoreAllMocks(); });

const SQUAT = { exercise_name: 'Goblet Squat', muscle_group: 'legs', sets_completed: 1, weight_per_set: [35], reps_per_set: [10], notes: '' };
const RUN = { exercise_name: 'Outdoor Run', muscle_group: 'cardio', sets_completed: 1, weight_per_set: [], reps_per_set: [], rpe: 6, notes: '3.1 miles, 28 min' };
it.each([['without a run', [SQUAT]], ['with a run in it', [SQUAT, RUN]]])('on the server of today a saved workout %s can be corrected', async (_n, exercises) => {
  mockRouteParams = { workout: JSON.stringify({ id: 'w1', workout_name: 'Mine', notes: '', duration_minutes: 50, exercises }) };
  const view = await render(
    <QueryClientProvider client={client}>
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}><WorkoutHistoryEditScreen /></SafeAreaProvider>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(view.getByText('Goblet Squat')).toBeTruthy());
  await act(async () => { fireEvent.press(view.getByLabelText('Add set to Goblet Squat')); });
  await act(async () => { fireEvent.press(view.getByLabelText('Save workout changes')); });
  expect(Alert.alert).not.toHaveBeenCalled();
  expect(mockGoBack).toHaveBeenCalled();
});
