/**
 * LINE-FRAME-M: with the switch off the workout is the page before "Line by line": its rows, its tab bar, its rest after the last
 * set and its question at Finish. Every other test of that page runs with the same line. The same fakes as
 * lineWorkout.screen.test.tsx. LINE-ON-M: in the code the switch is on.
 */
import React from 'react';
import { Alert } from 'react-native';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { buildActiveWorkoutExercises } from '../../../../../utils/workout/buildActiveWorkout';

jest.mock('../lineSwitch', () => ({ LINE_PAGES: false })); // the page before "Line by line" (LINE-TESTS-MOVE-M)
jest.mock('../../../../../config/featureFlags', () => ({ featureFlags: { romanChat: false, shareSheetV2: false, clientTrainV2: false } }));
const mockUser = { id: 'client-line', role: 'student', coach_id: 'coach-sam' };
jest.mock('../../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../../../components/coachless/JoinCoachState', () => ({ useClientNeedsCoach: () => false }));
let mockParams: Record<string, unknown> = {};
const mockNavigation = {
  navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), setParams: jest.fn(), isFocused: () => true, addListener: () => () => undefined,
};
jest.mock('@react-navigation/native', () => {
  const ReactLib = jest.requireActual('react');
  return {
    ...jest.requireActual('@react-navigation/native'),
    useNavigation: () => mockNavigation,
    useRoute: () => ({ params: mockParams }),
    useFocusEffect: (cb: () => void | (() => void)) => ReactLib.useEffect(() => cb(), [cb]),
  };
});
jest.mock('../../../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../../../storage/activeWorkoutSession', () => ({
  loadActiveWorkoutSession: jest.fn(async () => null),
  saveActiveWorkoutSession: jest.fn(async () => undefined),
  clearActiveWorkoutSession: jest.fn(async () => undefined),
}));
jest.mock('../../../../../components/HapticPressable', () => ({ __esModule: true, default: jest.requireActual('react-native').Pressable }));
jest.mock('../../../../../components/share/ShareSheet', () => ({ __esModule: true, default: () => null, ShareLink: () => null }));
const mockCatalog = [{ id: 'row', name: 'Cable Row', muscle: 'back', equipment: 'cable' }, { id: 'dip', name: 'Bench Dip', muscle: 'triceps', equipment: '' }];
jest.mock('../../../../../db/workoutDb', () => ({ getAllExercises: jest.fn(async () => mockCatalog) }));
jest.mock('../../../../../hooks/useApi', () => ({ useCreateWorkout: () => ({ isPending: false, mutate: jest.fn() }) }));
jest.mock('../../../../../api/workoutBuilderApi', () => ({
  workoutBuilderApi: { completeMyAssignment: jest.fn(async () => ({})), listMyAssignments: jest.fn(async () => [{ id: 'asg-line', assigned_by_coach_id: 'coach-sam' }]) },
}));
jest.mock('../../../../../offline', () => ({
  queueWorkout: jest.fn(async () => ({ id: 'queued', alreadySynced: false })),
  settleQueuedWorkout: jest.fn(async () => undefined),
  releaseQueuedWorkout: jest.fn(async () => undefined),
  triggerSync: jest.fn(async () => undefined),
  workoutSyncEvents: { on: jest.fn(), off: jest.fn() },
}));
jest.mock('../../../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async () => { throw Object.assign(new Error('HTTP 404'), { response: { status: 404 } }); }) },
  workoutApi: { getAll: jest.fn(async () => ({ data: [] })) },
}));
jest.mock('expo-keep-awake', () => ({ activateKeepAwakeAsync: jest.fn(async () => undefined), deactivateKeepAwake: jest.fn(async () => undefined) }));

import ActiveWorkoutScreen from '../../../ActiveWorkoutScreen';
import { summaryHidesTabBar } from '../../../../../navigation/workoutSummaryTabBar';

let qc: QueryClient;
beforeEach(() => {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(async () => { await cleanup(); qc.clear(); jest.restoreAllMocks(); });
const NAMES = ['Goblet Squat', 'Leg Press'];
async function open(assignmentId?: string): Promise<void> {
  const exercises = buildActiveWorkoutExercises({ exercises: NAMES.map((_name, i) => ({
    exercise_external_id: `seed:legs-00${i + 1}`, order: i + 1, sets: 1, reps_or_duration_seconds: 10, weight_lbs: 35, rest_seconds: 60, superset_group_id: null, notes: null,
  })) as never }).map((e, i) => ({ ...e, exerciseName: NAMES[i] }));
  mockParams = { routineName: 'Session A', assignmentId, exercises: JSON.stringify(exercises) };
  await render(<QueryClientProvider client={qc}><ActiveWorkoutScreen /></QueryClientProvider>);
  await waitFor(() => expect(screen.getByTestId('set-done-0-0')).toBeTruthy());
}
const tap = (testID: string) => act(async () => { fireEvent.press(screen.getByTestId(testID)); });
const drawn = () => JSON.stringify(screen.toJSON());

it('is on in the code', () => { expect(jest.requireActual('../lineSwitch').LINE_PAGES).toBe(true); });

it.each([['a coach\'s workout', 'asg-line'], ['a workout of the client\'s own', undefined]])('%s is today\'s page from the first set to Finish', async (_what, assignmentId) => {
  await open(assignmentId);
  expect(drawn()).not.toMatch(/"testID":"line-/);
  expect(screen.getAllByText(/^(Goblet Squat|Leg Press)$/).length).toBeGreaterThan(1); // every exercise on one page
  await tap('set-done-0-0');
  await tap('set-done-1-0');
  expect(screen.getByText('1:00')).toBeTruthy(); // the last set too has its rest
  expect(drawn()).not.toMatch(/"testID":"line-/);
  await tap('finish-workout');
  expect((Alert.alert as jest.Mock).mock.calls.at(-1)[0]).toBe('Finish workout?');
});

it('the workout and the page before it keep their tab bar', () => {
  for (const name of ['ActiveWorkout', 'WorkoutAssignmentDetail']) {
    const state = { index: 1, routes: [{ name: 'WorkoutMain' }, { name, params: {} }] };
    const route = { key: 'log', name: 'Log', state };
    expect(summaryHidesTabBar(route as never, { getState: () => ({ index: 0, routes: [route] }) } as never)).toBe(false);
  }
});
