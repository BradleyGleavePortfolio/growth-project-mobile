/**
 * LINE-FRAME-M: the real workout screen with the "Line by line" pages on: which page stands in front, that Done, the rest and
 * the last page follow one another, and that the engine under them saves as it does today. Only native storage, transport,
 * navigation and the screen lock are faked (loggerWeekOneM.screen.test.tsx's harness).
 */
import React from 'react';
import { AccessibilityInfo, Alert, BackHandler } from 'react-native';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { LineEngine } from '../lineModel';
import type { LineMenuProps } from '../LineMenu';
import { buildActiveWorkoutExercises } from '../../../../../utils/workout/buildActiveWorkout';

jest.mock('../lineSwitch', () => ({ LINE_PAGES: true }));
let mockEngine: LineEngine;
jest.mock('../LineMenu', () => {
  const { LineMenu } = jest.requireActual('../LineMenu');
  const { createElement } = jest.requireActual('react');
  return { LineMenu: (props: LineMenuProps) => { mockEngine = props.engine; return createElement(LineMenu, props); } };
});
jest.mock('../../../../../config/featureFlags', () => ({ featureFlags: { romanChat: false, shareSheetV2: false, clientTrainV2: false } }));
const mockUser = { id: 'client-line', role: 'student', coach_id: 'coach-sam' };
jest.mock('../../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
let mockNeedsCoach = false;
jest.mock('../../../../../components/coachless/JoinCoachState', () => ({ useClientNeedsCoach: () => mockNeedsCoach }));
let mockParams: Record<string, unknown> = {};
let mockInFront = true;
const mockNavigation = {
  navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), setParams: jest.fn(), isFocused: () => mockInFront, addListener: () => () => undefined,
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
let mockSaved: unknown = null;
const mockSave = jest.fn(async (..._saved: unknown[]) => undefined);
jest.mock('../../../../../storage/activeWorkoutSession', () => ({
  loadActiveWorkoutSession: jest.fn(async () => mockSaved),
  saveActiveWorkoutSession: (...saved: unknown[]) => mockSave(...saved),
  clearActiveWorkoutSession: jest.fn(async () => undefined),
}));
jest.mock('../../../../../components/HapticPressable', () => ({ __esModule: true, default: jest.requireActual('react-native').Pressable }));
jest.mock('../../../../../components/share/ShareSheet', () => ({ __esModule: true, default: () => null, ShareLink: () => null }));
const mockCatalog = [{ id: 'row', name: 'Cable Row', muscle: 'back', equipment: 'cable' }, { id: 'dip', name: 'Bench Dip', muscle: 'triceps', equipment: '' }];
jest.mock('../../../../../db/workoutDb', () => ({ getAllExercises: jest.fn(async () => mockCatalog) }));
const mockCreate = jest.fn();
jest.mock('../../../../../hooks/useApi', () => ({ useCreateWorkout: () => ({ isPending: false, mutate: (payload: unknown) => mockCreate(payload) }) }));
jest.mock('../../../../../api/workoutBuilderApi', () => ({
  workoutBuilderApi: { completeMyAssignment: jest.fn(async () => ({})), listMyAssignments: jest.fn(async () => [{ id: 'asg-line', assigned_by_coach_id: 'coach-sam' }]) },
}));
const mockQueue = jest.fn(async (..._saved: unknown[]) => ({ id: 'queued', alreadySynced: false }));
jest.mock('../../../../../offline', () => ({
  queueWorkout: (...saved: unknown[]) => mockQueue(...saved),
  settleQueuedWorkout: jest.fn(async () => undefined),
  releaseQueuedWorkout: jest.fn(async () => undefined),
  triggerSync: jest.fn(async () => undefined),
  workoutSyncEvents: { on: jest.fn(), off: jest.fn() },
}));
let mockHistory: unknown[] = [];
const mockGet = jest.fn((url: string) => (String(url).includes('/scheduling/my-coaches')
  ? Promise.resolve({ data: [{ coach_id: 'coach-sam', name: 'Sam Rivers' }] })
  : Promise.reject(Object.assign(new Error('HTTP 404'), { response: { status: 404 } }))));
jest.mock('../../../../../services/api', () => ({
  __esModule: true,
  default: { get: (url: string) => mockGet(url) },
  workoutApi: { getAll: jest.fn(async () => ({ data: mockHistory })) },
}));
jest.mock('expo-keep-awake', () => ({ activateKeepAwakeAsync: jest.fn(async () => undefined), deactivateKeepAwake: jest.fn(async () => undefined) }));

import ActiveWorkoutScreen from '../../../ActiveWorkoutScreen';

const SQUAT = { id: 'seed:legs-001', name: 'Goblet Squat', weight: 35 };
const ROW = { id: 'seed:pull-004', name: 'Dumbbell Row', weight: 40, superset: 'a' };
const PUSH = { id: 'seed:push-002', name: 'Push-up', weight: 0, superset: 'a' };
type Row = { id: string; name: string; weight?: number | null; sets?: number; reps?: number; rest?: number; superset?: string };
let qc: QueryClient;
let clock = 1_800_000_000_000;

async function open(rows: Row[], assignmentId: string | null = 'asg-line'): Promise<void> {
  const exercises = buildActiveWorkoutExercises({ exercises: rows.map((r, i) => ({
    exercise_external_id: r.id, order: i + 1, sets: r.sets ?? 2, reps_or_duration_seconds: r.reps ?? 10, weight_lbs: r.weight ?? null,
    rest_seconds: r.rest ?? 0, superset_group_id: r.superset ?? null, notes: null,
  })) as never }).map((e, i) => ({ ...e, exerciseName: rows[i].name }));
  mockParams = { routineName: 'Session A', assignmentId: assignmentId ?? undefined, exercises: JSON.stringify(exercises) };
  await render(<QueryClientProvider client={qc}><ActiveWorkoutScreen /></QueryClientProvider>);
  await waitFor(() => expect(screen.queryByTestId('line-waiting')).toBeNull());
}
/** One tap, a second after the one before it. */
const tap = (testID: string, later = 1000) => act(async () => { clock += later; fireEvent.press(screen.getByTestId(testID)); });
const button = () => screen.getByTestId('line-button').props.accessibilityLabel as string;
const page = () => ['now', 'pair', 'rest', 'done', 'menu', 'list'].filter((name) => screen.queryByTestId(`line-${name}`)).join();
const answer = (text: string) => act(async () => {
  await (Alert.alert as jest.Mock).mock.calls.at(-1)[2].find((b: { text: string }) => b.text === text).onPress?.();
});
const lastTime = (name: string, weight: number, reps: number) => [{ id: 'last', exercises: [{
  exercise_name: name, muscle_group: 'legs', sets_completed: 2, weight_per_set: [weight, weight], reps_per_set: [reps, reps],
}] }];
let back: Array<() => boolean> = [];

beforeEach(() => {
  jest.clearAllMocks();
  [mockSaved, mockHistory, mockInFront, mockNeedsCoach, back] = [null, [], true, false, []];
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  jest.spyOn(Date, 'now').mockImplementation(() => clock);
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation(((_name: string, cb: () => boolean) => {
    back.push(cb);
    return { remove: () => { back = back.filter((one) => one !== cb); } };
  }) as never);
});
afterEach(async () => { await cleanup(); qc.clear(); jest.restoreAllMocks(); });
const said = () => (AccessibilityInfo.announceForAccessibility as jest.Mock).mock.calls.map(([words]) => words);
it('LO: superset, each page once', async () => {
  await open([{ ...ROW, rest: 60 }, { ...PUSH, rest: 60 }]);
  for (let i = 0; i < 7 && page() !== 'done'; i++) { await tap('line-button'); console.log('SUPERSET', page(), JSON.stringify(said())); }
  expect(new Set(said()).size).toBe(said().length);
});
it('LO: change a set during rest, +30, and back to the rest', async () => {
  await open([{ ...SQUAT, sets: 3, rest: 60 }]);
  await tap('line-button');
  await tap('line-add');
  expect(said()).toHaveLength(1);
  await tap('line-change');
  console.log('CHANGE', page(), JSON.stringify(said()));
  await tap('line-button');
  console.log('BACK', page(), JSON.stringify(said()));
});
it('LO: the rest ends behind the dots', async () => {
  await open([{ ...SQUAT, sets: 3, rest: 60 }]);
  await tap('line-button');
  await tap('line-dots');
  await act(async () => { mockEngine.rest.end(); });
  console.log('MENU', page(), JSON.stringify(said()));
  await act(async () => { back.at(-1)?.(); });
  console.log('MENU CLOSED', page(), JSON.stringify(said()));
});
it('LO: no rest, two exercises', async () => {
  await open([{ ...SQUAT, sets: 1 }, { ...ROW, superset: undefined, sets: 1 }]);
  await tap('line-button');
  console.log('NOREST', page(), JSON.stringify(said()));
});
it('LO: typing a number says nothing', async () => {
  await open([{ ...SQUAT, sets: 2 }]);
  await tap('line-weight');
  const box = screen.getByDisplayValue('35');
  await act(async () => { fireEvent.changeText(box, '45'); });
  expect(said()).toEqual([]);
});
