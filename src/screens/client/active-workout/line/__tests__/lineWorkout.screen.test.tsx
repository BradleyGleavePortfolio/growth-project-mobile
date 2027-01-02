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

it('a set, its rest, the next set, and after the last one no rest but the last page', async () => {
  await open([{ ...SQUAT, rest: 60 }]);
  expect(page()).toBe('now');
  expect([screen.getByText('Set 1 of 2'), screen.getByText('Goblet Squat'), button()]).toBeTruthy();
  expect(button()).toBe('Done');
  await tap('line-button');
  expect([page(), button()]).toEqual(['rest', 'Start set 2']);
  expect(screen.getByText('1:00')).toBeTruthy();
  expect(screen.getByTestId('line-bar').props.accessibilityValue.now).toBe(50);
  await tap('line-button');
  expect(page()).toBe('now');
  expect(screen.getByText('Set 2 of 2')).toBeTruthy();
  await tap('line-button');
  expect([page(), button()]).toEqual(['done', 'Send to Sam']);
  expect(mockQueue).not.toHaveBeenCalled(); // nothing is saved before Send
});

it('two fast taps are one: the second does not end the rest, and on the last set it does not send', async () => {
  await open([{ ...SQUAT, sets: 2, rest: 60 }]);
  await tap('line-button');
  await tap('line-button', 80);
  expect(page()).toBe('rest');
  await tap('line-button');
  await tap('line-button');
  expect(page()).toBe('done');
  await tap('line-button', 80);
  expect(mockQueue).not.toHaveBeenCalled();
});

it('Send saves once, with what the coach reads', async () => {
  await open([{ ...SQUAT, sets: 1 }]);
  await tap('line-button');
  await tap('line-button');
  await tap('line-button');
  expect(mockQueue).toHaveBeenCalledTimes(1);
  expect(mockQueue.mock.calls[0][0]).toMatchObject({
    payload: { workout_name: 'Session A', exercises: [{ weight_per_set: [35], reps_per_set: [10] }] }, assignment: { assignmentId: 'asg-line' },
  });
  expect(mockCreate).toHaveBeenCalledTimes(1);
});

it('a workout without a coach ends on the same page, and nobody asks who the coach is', async () => {
  await open([{ ...SQUAT, sets: 1 }], null);
  await tap('line-button');
  expect([page(), button()]).toEqual(['done', 'Finish workout']);
  await tap('line-button');
  expect(mockQueue).toHaveBeenCalledTimes(1);
  expect(mockQueue.mock.calls[0][0]).toMatchObject({ assignment: null });
  expect(mockGet.mock.calls.filter(([url]) => String(url).includes('my-coaches'))).toEqual([]);
});

it('a superset: both exercises of the round, then the rest', async () => {
  await open([{ ...ROW, rest: 60 }, { ...PUSH, rest: 60 }]);
  expect(page()).toBe('pair');
  expect([screen.getByText('Round 1 of 2'), screen.getByText('Dumbbell Row')]).toHaveLength(2);
  await tap('line-button');
  expect(page()).toBe('pair');
  expect(screen.getByText('Push-up')).toBeTruthy();
  await tap('line-button');
  expect([page(), button()]).toEqual(['rest', 'Start set 2']);
});

it('a weight nobody knows is asked for once; a blank takes last time\'s numbers before it is saved', async () => {
  await open([{ ...SQUAT, weight: null, sets: 1 }]);
  expect(button()).toBe('Add weight');
  await tap('line-button');
  expect([page(), button()]).toEqual(['now', 'Done']);
  await cleanup();
  mockHistory = lastTime('Goblet Squat', 30, 8);
  await open([{ ...SQUAT, weight: null, sets: 1 }]);
  await waitFor(() => expect(button()).toBe('Done'));
  await tap('line-button');
  await tap('line-button');
  expect(mockQueue.mock.calls[0][0]).toMatchObject({ payload: { exercises: [{ weight_per_set: [30] }] } });
});

it('the dots open what stands behind them, and Android\'s Back closes it; a page over the workout keeps its own Back', async () => {
  await open([SQUAT]);
  const before = back.length;
  await tap('line-dots');
  expect(page()).toBe('menu');
  expect(back).toHaveLength(before + 1);
  mockInFront = false;
  expect(back.at(-1)!()).toBe(false);
  mockInFront = true;
  await act(async () => { expect(back.at(-1)!()).toBe(true); });
  expect(page()).toBe('now');
  await tap('line-dots');
  await tap('line-cross');
  expect(page()).toBe('now');
});

it('an empty workout is the list with Add exercise; the list of exercises opens over the page', async () => {
  await open([], null);
  expect(page()).toBe('list');
  expect([screen.getByText('No exercises yet. Add the first one below.'), button()]).toHaveLength(2);
  await tap('line-button');
  await act(async () => { fireEvent.press(await screen.findByText('Bench Dip')); });
  expect(page()).toBe('now');
  expect(screen.getByText('Bench Dip')).toBeTruthy();
});

it('a workout that comes back with every set done opens on its last page; Keep training is the set done last', async () => {
  const done = (doneOrder: number) => ({ weight: 35, reps: 10, completed: true, doneOrder });
  mockSaved = { isStale: false, session: {
    version: 1, startedAtMs: clock - 60_000, updatedAtMs: clock, routineName: 'Session A', exercisesJson: '[]', assignmentId: 'asg-line', idempotencyKey: 'k', workoutNotes: '',
    sessionExercises: [['Goblet Squat', 2], ['Leg Press', 1]].map(([exerciseName, order]) => ({ exerciseId: exerciseName, exerciseName, sets: [done(Number(order))] })),
  } };
  await open([SQUAT]);
  expect(page()).toBe('done');
  await tap('line-cross');
  await answer('Keep training');
  expect(page()).toBe('now');
  expect(screen.getByText('Goblet Squat')).toBeTruthy();
});

it('Back asks as today; over the last page "Finish and log" sends and "Keep training" goes back to the sets', async () => {
  await open([{ ...SQUAT, sets: 1 }]);
  await tap('line-button');
  await tap('line-cross');
  expect((Alert.alert as jest.Mock).mock.calls.at(-1)[0]).toBe('Log this workout?');
  await answer('Keep training');
  expect(page()).toBe('now');
  await tap('line-button'); // the set is done already: on to the last page again
  expect(page()).toBe('done');
  await tap('line-cross');
  await answer('Finish and log');
  expect(mockQueue).toHaveBeenCalledTimes(1);
});

describe('the doors into the engine that the next pages use', () => {
  const doors = async (rows: Row[]) => { await open(rows); await tap('line-dots'); };
  const use = (what: (engine: LineEngine) => void) => act(async () => { what(mockEngine); });

  it('the rest of a superset is changed for both exercises, a note for one', async () => {
    await doors([ROW, PUSH, SQUAT]);
    await use((engine) => { engine.setRest(1, 75); engine.setNote(2, 'Slow'); engine.setNotes('All of it'); });
    expect(mockEngine.exercises.map((e) => e.restSec)).toEqual([75, 75, 0]);
    expect([mockEngine.exercises[2].notes, mockEngine.notes]).toEqual(['Slow', 'All of it']);
  });

  it('LINE-MENU-M: the count holds the sets that were taken out of the coach\'s workout, as the coach reads it', async () => {
    await doors([SQUAT, { ...ROW, sets: 3 }]);
    await use((engine) => engine.toggle(0, 0));
    expect(mockEngine.totals).toEqual({ done: 1, sets: 5 });
    await use((engine) => engine.remove(1));
    await use((engine) => engine.addSet(0));
    expect(mockEngine.exercises.map((e) => e.sets.length)).toEqual([3]);
    expect(mockEngine.totals).toEqual({ done: 1, sets: 6 });
  });

  const pick = async (name: string) => { const found = await screen.findByText(name); await act(async () => { fireEvent.press(found); }); };
  const places = () => mockEngine.exercises.map((e) => [e.exerciseName, e.planOrder ?? e.insteadOf]);

  it.each([['with the coach', false], ['whose coach has left', true]])('LINE-MENU-M: a client %s: which exercises are the coach\'s is read from the exercise itself', async (_, left) => {
    mockNeedsCoach = left;
    await doors([SQUAT, { ...ROW, superset: undefined }]);
    await use((engine) => engine.swap(1));
    await pick('Bench Dip');
    await use((engine) => engine.add());
    await pick('Cable Row');
    expect(places()).toEqual([['Goblet Squat', 1], ['Bench Dip', 2], ['Cable Row', null]]);
  });

  it('LINE-MENU-M: swapped and swapped back it is the coach\'s own again', async () => {
    await doors([SQUAT, { id: 'dip', name: 'Bench Dip' }]);
    await use((engine) => engine.swap(1));
    await pick('Cable Row');
    expect(mockEngine.exercises[1]).toMatchObject({ exerciseName: 'Cable Row', insteadOf: 2 });
    await use((engine) => engine.swap(1));
    await pick('Bench Dip');
    expect(places()).toEqual([['Goblet Squat', 1], ['Bench Dip', 2]]);
    expect(mockEngine.exercises[1]).not.toHaveProperty('insteadOf');
  });

  it('a swap can begin with the muscle of the exercise', async () => {
    await doors([SQUAT]);
    await use((engine) => engine.swap(0, 'back'));
    expect([await screen.findByText('Cable Row'), screen.getByText('Choose replacement')]).toHaveLength(2);
    expect(screen.queryByText('Bench Dip')).toBeNull();
  });

  it('Save for later writes the workout with its moment and closes; 30 seconds more; how to', async () => {
    await doors([{ ...SQUAT, rest: 60 }]);
    await use((engine) => engine.toggle(0, 0));
    await use((engine) => engine.rest.add());
    expect(mockEngine.rest).toMatchObject({ on: true, seconds: 90, total: 90 });
    await use((engine) => engine.howTo(0));
    expect(mockNavigation.navigate).toHaveBeenCalledWith('ExerciseDetail', expect.anything());
    await use((engine) => engine.saveForLater());
    expect(JSON.stringify(mockSave.mock.calls.at(-1))).toContain(`"savedForLaterAtMs":${clock}`);
    expect(mockNavigation.goBack).toHaveBeenCalledTimes(1);
    expect(mockQueue).not.toHaveBeenCalled();
  });

  it('how it felt and the own words wait with the workout: there again after Save for later, and an older workout opens without them', async () => {
    type Saved = Record<string, unknown>;
    const again = async (session: Saved) => {
      await cleanup();
      mockSaved = { isStale: false, session: { ...session, version: 1, updatedAtMs: clock } };
      await doors([{ ...SQUAT, rest: 60 }]);
      return mockEngine.finished;
    };
    await doors([{ ...SQUAT, rest: 60 }]);
    await use((engine) => engine.toggle(0, 0));
    await use((engine) => engine.saveForLater());
    expect(Object.keys(mockSave.mock.calls.at(-1)![1] as Saved).filter((key) => ['effort', 'coachNote'].includes(key))).toEqual([]); // not answered
    await use((engine) => { engine.finished.setEffort(8); engine.finished.setNote('Felt strong'); });
    await use((engine) => engine.saveForLater());
    const saved = JSON.parse(JSON.stringify(mockSave.mock.calls.at(-1)![1])) as Saved;
    expect(saved).toMatchObject({ effort: 8, coachNote: 'Felt strong' });
    expect(mockQueue).not.toHaveBeenCalled(); // on this phone alone
    expect(await again(saved)).toMatchObject({ effort: 8, note: 'Felt strong' });
    const { effort: _effort, coachNote: _coachNote, ...older } = saved;
    expect(await again(older)).toMatchObject({ effort: null, note: '' });
    expect(mockEngine.exercises[0].sets[0].completed).toBe(true);
  });
});

it('nothing speaks by itself: a recent best waits for the last page', async () => {
  mockHistory = lastTime('Goblet Squat', 30, 10);
  await open([{ ...SQUAT, sets: 1 }]);
  await act(async () => { await Promise.resolve(); });
  await tap('line-button');
  expect(page()).toBe('done');
  expect(AccessibilityInfo.announceForAccessibility).not.toHaveBeenCalled();
});

it('SPEAK-13: a screen reader hears the rest and the set that opens, each once, and nothing for the page it is on', async () => {
  const said = () => (AccessibilityInfo.announceForAccessibility as jest.Mock).mock.calls.map(([words]) => words);
  await open([{ ...SQUAT, rest: 60 }]);
  expect(said()).toEqual([]);
  await tap('line-button');
  expect(said()).toEqual(['Rest 60 seconds. Goblet Squat, 35 pounds, 10 times']);
  await tap('line-more');
  await act(async () => { back.at(-1)?.(); });
  expect([page(), said().length]).toEqual(['rest', 1]);
  await tap('line-button');
  expect(said().slice(1)).toEqual(['Set 2 of 2. Goblet Squat, 35 pounds, 10 times']);
  await tap('line-button');
  expect([page(), said().length]).toEqual(['done', 2]);
});
