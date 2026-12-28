/**
 * LO-LINE-FRAME-1-1: the real workout screen with the "Line by line" pages on, walked by the ways the next orders build on: a
 * page behind the dots with a Back of its own, a set changed over a rest, a typed 0, skipping, sets left open, no signal, a
 * refusal, a swap. The harness is lineWorkout.screen.test.tsx's.
 */
import React, { useEffect, useState } from 'react';
import { Alert, BackHandler } from 'react-native';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { LineEngine } from '../lineModel';
import type { LineMenuProps } from '../LineMenu';
import type { LineRestProps } from '../LineRest';
import type { LineSetProps } from '../LineNow';
import type { LineListProps } from '../LineList';
import { buildActiveWorkoutExercises } from '../../../../../utils/workout/buildActiveWorkout';

jest.mock('../lineSwitch', () => ({ LINE_PAGES: true }));
// The stubs as they are, and what each was given; the menu can open a page of its own, as "Exercise notes" will be.
let mockMenu: LineMenuProps; let mockRest: LineRestProps; let mockNow: LineSetProps; let mockList: LineListProps;
let mockOpenNotes: (open: boolean) => void = () => undefined; let mockNotesOpen = false;
const MockNotes = () => {
  const [open, setOpen] = useState(false);
  [mockOpenNotes, mockNotesOpen] = [setOpen, open];
  useEffect(() => {
    if (!open) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setOpen(false); return true; });
    return () => sub.remove();
  }, [open]);
  return null;
};
jest.mock('../LineMenu', () => { const { LineMenu } = jest.requireActual('../LineMenu'); const { Fragment, createElement } = jest.requireActual('react');
  return { LineMenu: (props: LineMenuProps) => { mockMenu = props; return createElement(Fragment, null, createElement(MockNotes), createElement(LineMenu, props)); } }; });
jest.mock('../LineRest', () => { const { LineRest } = jest.requireActual('../LineRest'); const { createElement } = jest.requireActual('react');
  return { LineRest: (props: LineRestProps) => { mockRest = props; return createElement(LineRest, props); } }; });
jest.mock('../LineNow', () => { const { LineNow } = jest.requireActual('../LineNow'); const { createElement } = jest.requireActual('react');
  return { LineNow: (props: LineSetProps) => { mockNow = props; return createElement(LineNow, props); } }; });
jest.mock('../LineList', () => { const { LineList } = jest.requireActual('../LineList'); const { createElement } = jest.requireActual('react');
  return { LineList: (props: LineListProps) => { mockList = props; return createElement(LineList, props); } }; });
jest.mock('../../../../../config/featureFlags', () => ({ featureFlags: { romanChat: false, shareSheetV2: false, clientTrainV2: false } }));
const mockUser = { id: 'client-line', role: 'student', coach_id: 'coach-sam' };
jest.mock('../../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../../../components/coachless/JoinCoachState', () => ({ useClientNeedsCoach: () => false }));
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
jest.mock('../../../../../hooks/useApi', () => ({ useCreateWorkout: () => ({ isPending: false, mutate: (payload: unknown, answers: unknown) => mockCreate(payload, answers) }) }));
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
  [mockSaved, mockHistory, mockInFront, back] = [null, [], true, []];
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  jest.spyOn(Date, 'now').mockImplementation(() => clock);
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation(((_name: string, cb: () => boolean) => {
    back.push(cb);
    return { remove: () => { back = back.filter((one) => one !== cb); } };
  }) as never);
});
afterEach(async () => { await cleanup(); qc.clear(); jest.restoreAllMocks(); });

const use = (what: () => void) => act(async () => { what(); });
type Answers = { onError: (err: unknown) => void };
const refuse = (err: unknown) => act(async () => { (mockCreate.mock.calls.at(-1)![1] as Answers).onError(err); });
const PRESS = { id: 'seed:push-001', name: 'Bench Press', weight: 95 };

it('a page behind the dots that has a Back of its own keeps it while the workout\'s clock runs', async () => {
  await open([SQUAT]);
  await tap('line-dots');
  await use(() => mockOpenNotes(true));
  expect(mockNotesOpen).toBe(true);
  // Two seconds of the workout's clock go by.
  await act(async () => { clock += 2000; await new Promise((later) => { setTimeout(later, 2200); }); });
  await act(async () => { back.at(-1)!(); }); // Android: the one that was added last is asked first
  expect([page(), mockNotesOpen]).toEqual(['menu', false]);
}, 15000);

it('Change set 1 over a running rest: Done goes back to the same rest, the set stays done', async () => {
  await open([{ ...SQUAT, sets: 3, rest: 60 }]);
  await tap('line-button');
  expect([page(), mockRest.last, mockRest.at]).toEqual(['rest', { exercise: 0, set: 0 }, { exercise: 0, set: 1 }]);
  await use(() => mockRest.onPick(mockRest.last!));
  expect([page(), !!screen.getByText('Set 1 of 3'), button()]).toEqual(['now', true, 'Done']);
  await use(() => mockNow.engine.enter(0, 0, 'weight', 40));
  await tap('line-button');
  expect(page()).toBe('rest');
  expect(mockRest.engine.rest).toMatchObject({ on: true, total: 60 });
  expect(mockRest.engine.exercises[0].sets.map((s) => [s.weight, s.completed])).toEqual([[40, true], [35, false], [35, false]]);
});

it('a typed 0 stays 0; a blank count beside it still takes last time\'s', async () => {
  mockHistory = lastTime('Goblet Squat', 30, 8);
  await open([{ ...SQUAT, weight: null, reps: 0, sets: 1 }]);
  await waitFor(() => expect(mockNow.engine.historyState).toBe('loaded'));
  await use(() => mockNow.onDone(['weight']));
  await tap('line-button');
  expect(mockQueue.mock.calls[0][0]).toMatchObject({ payload: { exercises: [{ weight_per_set: [0], reps_per_set: [8] }] } });
});

it('skip: the client begins with the third exercise, the workout goes on after it, comes round, and ends', async () => {
  await open([{ ...SQUAT, sets: 1 }, { ...PRESS, sets: 1 }, { ...ROW, superset: undefined, sets: 2 }]);
  await tap('line-dots');
  await use(() => mockMenu.onList());
  expect(page()).toBe('list');
  await use(() => mockList.onPick({ exercise: 2, set: 0 }));
  expect(screen.getByText('Dumbbell Row')).toBeTruthy();
  const seen: string[] = [];
  for (let i = 0; i < 4; i += 1) { seen.push(`${mockNow.at.exercise}.${mockNow.at.set}`); await tap('line-button'); }
  expect([seen, page()]).toEqual([['2.0', '2.1', '0.0', '1.0'], 'done']);
});

it('sets left open: Finish from the dots opens the last page, Keep training is the next open set, and only done sets are sent', async () => {
  await open([{ ...SQUAT, sets: 3 }]);
  await tap('line-button');
  await tap('line-dots');
  await tap('line-button');
  expect(page()).toBe('done');
  await tap('line-cross');
  expect((Alert.alert as jest.Mock).mock.calls.at(-1)[1]).toContain('Finishing leaves out the sets you have not done.');
  await answer('Keep training');
  expect([page(), !!screen.getByText('Set 2 of 3')]).toEqual(['now', true]);
  await tap('line-dots');
  await tap('line-button');
  await tap('line-button');
  expect(mockQueue.mock.calls[0][0]).toMatchObject({ payload: { exercises: [{ weight_per_set: [35] }] } });
  expect(mockQueue).toHaveBeenCalledTimes(1);
});

it('no signal: the last page stays, Try again sends the same, the cross goes to Train; also without a coach', async () => {
  for (const assignmentId of ['asg-line', null]) {
    mockQueue.mockClear();
    await open([{ ...SQUAT, sets: 1 }], assignmentId);
    await tap('line-button');
    await tap('line-button');
    await refuse(new Error('Network Error'));
    expect([page(), button()]).toEqual(['done', 'Try again']);
    await tap('line-button');
    expect(mockQueue).toHaveBeenCalledTimes(2);
    expect(mockQueue.mock.calls[1]).toEqual(mockQueue.mock.calls[0]);
    await refuse(new Error('Network Error'));
    await tap('line-cross');
    expect(mockNavigation.dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'POP_TO' }));
    mockNavigation.dispatch.mockClear();
    await cleanup();
  }
});

it('a refused workout: the alert, the sets stay, and there is a way to send again and a way out', async () => {
  await open([{ ...SQUAT, sets: 1 }]);
  await tap('line-button');
  await tap('line-button');
  await refuse({ response: { status: 422, data: { error: { code: 'NOPE', message: 'The plan is over.' } } } });
  expect(page()).toBe('now');
  await tap('line-button');
  expect([page(), button()]).toEqual(['done', 'Send to Sam']);
  await tap('line-cross');
  const [, , answers] = (Alert.alert as jest.Mock).mock.calls.at(-1) as [string, string, Array<{ text: string }>];
  expect(answers.map(({ text }) => text)).toContain('Keep training');
  expect(answers).toHaveLength(3);
});

it('a swap after a done set, a set added and an exercise removed behind the dots: the page in front is always a set that is there', async () => {
  await open([{ ...SQUAT, sets: 2 }, { ...PRESS, sets: 1 }]);
  await tap('line-button');
  await tap('line-dots');
  await use(() => mockMenu.engine.swap(0, 'back'));
  await answer('Choose replacement');
  await act(async () => { fireEvent.press(await screen.findByText('Cable Row')); });
  expect(mockMenu.engine.exercises.map((e) => [e.exerciseName, e.sets.length])).toEqual([['Goblet Squat', 1], ['Cable Row', 1], ['Bench Press', 1]]);
  await use(() => mockMenu.onPick(null));
  expect([page(), !!screen.getByText('Cable Row')]).toEqual(['now', true]);
  await tap('line-dots');
  await use(() => mockMenu.engine.remove(mockMenu.at.exercise));
  await use(() => mockMenu.engine.addSet(mockMenu.at.exercise));
  await use(() => mockMenu.onClose());
  expect([!!screen.getByText('Bench Press'), !!screen.getByText('Set 1 of 2')]).toEqual([true, true]);
});
