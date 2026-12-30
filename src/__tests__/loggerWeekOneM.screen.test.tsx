/**
 * LOGGER-WEEK-ONE-M: a client's first week in the live workout loses nothing. The real screen; only native storage,
 * transport, navigation and the screen lock are faked (bwLocalM.screen.test.tsx's harness). The leave question with
 * the real navigators is src/navigation/__tests__/loggerSaveForLater.nav.test.tsx.
 */
import React from 'react';
import { Alert, TextInput } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { buildActiveWorkoutExercises } from '../utils/workout/buildActiveWorkout';

const mockFlags = { romanChat: false, shareSheetV2: false, clientTrainV2: false };
jest.mock('../screens/client/active-workout/line/lineSwitch', () => ({ LINE_PAGES: false })); // the page before "Line by line" (LINE-TESTS-MOVE-M)
jest.mock('../config/featureFlags', () => ({ get featureFlags() { return mockFlags; } }));
const mockUser = { id: 'client-week-one', role: 'student', coach_id: 'coach-sam' };
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../components/coachless/JoinCoachState', () => ({ useClientNeedsCoach: () => false }));
let mockParams: Record<string, unknown> = {};
const mockListeners: Record<string, (e?: unknown) => void> = {};
const mockNavigation = {
  navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), setParams: jest.fn(),
  addListener: (name: string, cb: (e?: unknown) => void) => { mockListeners[name] = cb; return () => undefined; },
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
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../storage/activeWorkoutSession', () => ({
  loadActiveWorkoutSession: jest.fn(async () => null),
  saveActiveWorkoutSession: jest.fn(async () => undefined),
  clearActiveWorkoutSession: jest.fn(async () => undefined),
}));
jest.mock('../components/tutorial/TutorialTarget', () => ({
  __esModule: true, default: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../components/HapticPressable', () => ({ __esModule: true, default: jest.requireActual('react-native').Pressable }));
jest.mock('../components/share/ShareSheet', () => ({ __esModule: true, default: () => null, ShareLink: () => null }));
jest.mock('../db/workoutDb', () => ({ getAllExercises: jest.fn(async () => []) }));
const mockCreate = jest.fn();
jest.mock('../hooks/useApi', () => ({ useCreateWorkout: () => ({ isPending: false, mutate: (payload: unknown) => mockCreate(payload) }) }));
jest.mock('../api/workoutBuilderApi', () => ({
  workoutBuilderApi: { completeMyAssignment: jest.fn(async () => ({})), listMyAssignments: jest.fn(async () => []) },
}));
jest.mock('../offline', () => ({
  queueWorkout: jest.fn(async () => ({ id: 'queued', alreadySynced: false })),
  settleQueuedWorkout: jest.fn(async () => undefined),
  releaseQueuedWorkout: jest.fn(async () => undefined),
  triggerSync: jest.fn(async () => undefined),
  workoutSyncEvents: { on: jest.fn(), off: jest.fn() },
}));
let mockHistory: unknown[] = [];
// No connection for the catalog: the list inside the app says each exercise's equipment (exerciseByIdQuery).
jest.mock('../services/api', () => ({
  __esModule: true,
  default: {
    get: jest.fn((url: string) => (String(url).includes('/scheduling/my-coaches')
      ? Promise.resolve({ data: [{ coach_id: 'coach-sam', name: 'Sam Rivers' }] })
      : Promise.reject(Object.assign(new Error('HTTP 404'), { response: { status: 404 } })))),
  },
  workoutApi: { getAll: jest.fn(async () => ({ data: mockHistory })) },
}));
// The phone's screen lock, as the native module keeps it: on while any tag holds it.
const mockTags = new Set<string>();
jest.mock('expo-keep-awake', () => ({
  activateKeepAwakeAsync: jest.fn(async (tag: string) => { mockTags.add(tag); }),
  deactivateKeepAwake: jest.fn(async (tag: string) => { mockTags.delete(tag); }),
}));
const screenStaysOn = () => mockTags.size > 0;

import ActiveWorkoutScreen from '../screens/client/ActiveWorkoutScreen';
import api, { workoutApi } from '../services/api';
import { loadActiveWorkoutSession, saveActiveWorkoutSession } from '../storage/activeWorkoutSession';

const PRESS = { id: 'seed:push-011', name: 'Dumbbell Bench Press' };
const LEG_PRESS = { id: 'seed:legs-004', name: 'Leg Press' };
const PULL_UP = { id: 'seed:pull-001', name: 'Pull Up' };
const TREADMILL = { id: 'seed:cardio-001', name: 'Treadmill Run' };
const UNKNOWN = { id: '0025', name: 'Coach special' };

type Row = { id: string; name: string; weight?: number | null; sets?: number; reps?: number; rest?: number; unit?: string; superset?: string };
type View = Awaited<ReturnType<typeof render>>;
let qc: QueryClient;

/** A coach's workout as Train opens it (the real seed builder). */
async function open(...rows: Row[]): Promise<View> {
  const exercises = buildActiveWorkoutExercises({ exercises: rows.map((r, i) => ({
    exercise_external_id: r.id, order: i + 1, sets: r.sets ?? 3, reps_or_duration_seconds: r.reps ?? 10, weight_lbs: r.weight ?? null,
    rest_seconds: r.rest ?? 0, superset_group_id: r.superset ?? null, notes: null, ...(r.unit ? { unit: r.unit } : {}),
  })) as never }).map((e, i) => ({ ...e, exerciseName: rows[i].name }));
  mockParams = { routineName: 'Monday upper', assignmentId: 'asg-week-one', exercises: JSON.stringify(exercises) };
  const view = await render(<QueryClientProvider client={qc}><ActiveWorkoutScreen /></QueryClientProvider>);
  await waitFor(() => expect(view.getByTestId('set-done-0-0')).toBeTruthy());
  return view;
}
const tap = (view: View, testID: string) => act(async () => { fireEvent.press(view.getByTestId(testID)); });
const type = (view: View, testID: string, text: string) => act(async () => { fireEvent.changeText(view.getByTestId(testID), text); });
/** Time on the test clock (the case begins with jest.useFakeTimers): a busy machine cannot turn the order of two timers round. */
const pass = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const AUTOSAVE = 500; // the logger writes this long after the last change
const pill = (view: View, exercise: number, set: number) => view.getByTestId(`set-done-${exercise}-${set}`);
const isDone = (view: View, exercise: number, set: number) => pill(view, exercise, set).props.accessibilityState?.checked === true;
/** What Finish sends for one exercise: the numbers the coach reads. */
async function finished(view: View): Promise<Array<{ weight_per_set: number[]; reps_per_set: number[] }>> {
  await tap(view, 'finish-workout');
  const ask = (Alert.alert as jest.Mock).mock.calls.find((c) => c[0] === 'Finish workout?');
  await act(async () => { await ask[2].find((b: { text: string }) => b.text === 'Finish').onPress(); });
  return mockCreate.mock.calls[0][0].exercises;
}
/** The boxes that were told to come into use, one after the other. */
const focused = () => (TextInput as unknown as { prototype: { focus: jest.Mock } }).prototype.focus.mock.instances.map((field) => (field as { props: { testID: string } }).props.testID);
const lastTime = (name: string, weights: number[], reps: number[]) => [{ id: 'last', exercises: [{
  exercise_name: name, muscle_group: 'chest', sets_completed: weights.length, weight_per_set: weights, reps_per_set: reps,
}] }];

beforeEach(() => {
  jest.clearAllMocks();
  mockTags.clear();
  mockHistory = [];
  mockFlags.clientTrainV2 = false;
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(async () => {
  await cleanup();
  qc.clear();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('1. correcting a done set', () => {
  it('U1: 40 changed to 45 on a done set, then the tick: the set stays done, reads 45, and Finish sends 45', async () => {
    const view = await open({ ...PRESS, weight: 40, sets: 2 });
    await tap(view, 'set-done-0-0');
    await tap(view, 'set-value-0-0');
    await type(view, 'set-weight-0-0', '45');
    expect(pill(view, 0, 0).props.accessibilityLabel).toBe('Mark set 1 done');
    await tap(view, 'set-done-0-0');
    expect(isDone(view, 0, 0)).toBe(true);
    expect(view.queryByTestId('set-weight-0-0')).toBeNull(); // the fields closed
    expect(view.getByLabelText('Set 1, 45 pounds, 10 reps. Change the numbers')).toBeTruthy();
    expect((await finished(view))[0]).toMatchObject({ weight_per_set: [45], reps_per_set: [10] });
  });

  it('U2: with the numbers closed the tick works as before: a second tap un-does the set', async () => {
    const view = await open({ ...PRESS, weight: 40, sets: 2 });
    await tap(view, 'set-done-0-0');
    expect(isDone(view, 0, 0)).toBe(true);
    await tap(view, 'set-done-0-0');
    expect(isDone(view, 0, 0)).toBe(false);
  });

  it('U3: 0 typed over a done set reads 0 afterwards, not last time\'s number', async () => {
    mockHistory = lastTime(PRESS.name, [135, 135], [8, 8]);
    const view = await open({ ...PRESS, weight: 40, sets: 2 });
    await tap(view, 'set-done-0-0');
    await tap(view, 'set-value-0-0');
    await type(view, 'set-weight-0-0', '0');
    await tap(view, 'set-done-0-0');
    expect(view.getByLabelText('Set 1, 0 pounds, 10 reps. Change the numbers')).toBeTruthy();
    expect((await finished(view))[0]).toMatchObject({ weight_per_set: [0] });
  });
});

/**
 * LOGGER-SUPERSET-M: an iPhone selects the old number only in a box that is told to come into use (React Native 0.85.3,
 * RCTTextInputComponentView.mm reads selectTextOnFocus in the command focus alone): with autoFocus the cursor stands
 * behind the 135, and 140 becomes 135140.
 */
describe('the numbers of a set on an iPhone', () => {
  it('135 is tapped and 140 is typed: it reads 140', async () => {
    const view = await open({ ...PRESS, weight: 135 });
    await tap(view, 'set-value-0-1');
    const box = () => view.getByTestId('set-weight-0-1').props;
    let selected = focused().includes('set-weight-0-1') && box().selectTextOnFocus === true;
    for (const key of '140') {
      await type(view, 'set-weight-0-1', selected ? key : `${box().value}${key}`);
      selected = false;
    }
    expect(box().value).toBe('140');
  });

  it('the box is asked for once an opening: what is typed, a tick beside it and last time\'s numbers do not select it again', async () => {
    const view = await open({ ...PRESS, weight: 135 });
    expect(focused()).toEqual([]);
    await tap(view, 'set-value-0-1');
    await type(view, 'set-weight-0-1', '1');
    await type(view, 'set-reps-0-1', '9');
    await tap(view, 'set-done-0-0');
    expect(focused()).toEqual(['set-weight-0-1']);
    expect(view.getByTestId('set-weight-0-1').props.autoFocus).toBeFalsy();
    await tap(view, 'set-done-0-1'); // done and closed
    await tap(view, 'set-value-0-1');
    expect(focused()).toEqual(['set-weight-0-1', 'set-weight-0-1']);
  });

  it('"Add weight" on a set whose empty box is open already puts the cursor back in it', async () => {
    const view = await open(PRESS);
    await tap(view, 'set-value-0-1');
    await tap(view, 'set-done-0-1');
    expect(view.getByText('0 / 3 sets')).toBeTruthy();
    expect(focused()).toEqual(['set-weight-0-1', 'set-weight-0-1']);
  });
});

describe('2. no weight from the coach and no last time', () => {
  it('Z1: the first tap on the pill opens the weight field and saves nothing; 40 and a second tap save 40', async () => {
    const view = await open(PRESS);
    expect(within(pill(view, 0, 0)).getByText('Add weight')).toBeTruthy();
    expect(pill(view, 0, 0).props).toMatchObject({ accessibilityLabel: 'Add a weight for set 1', accessibilityRole: 'button' });
    expect(view.getAllByText('0 lb × 10')).toHaveLength(2); // the rows keep their words
    await tap(view, 'set-done-0-0');
    expect(view.getByText('0 / 3 sets')).toBeTruthy();
    // The next set's field was there before the tap: the cursor is put in it.
    expect(focused()).toEqual(['set-weight-0-0']);
    expect(pill(view, 0, 0).props.accessibilityRole).toBe('checkbox');
    await type(view, 'set-weight-0-0', '40');
    await tap(view, 'set-done-0-0');
    expect(view.getByText('1 / 3 sets')).toBeTruthy();
    expect((await finished(view))[0]).toMatchObject({ weight_per_set: [40] });
  });

  it('Z2: a set that is only text opens with the cursor in its weight field', async () => {
    const view = await open(PRESS);
    await tap(view, 'set-done-0-1');
    expect(focused()).toEqual(['set-weight-0-1']);
    expect(view.getByText('0 / 3 sets')).toBeTruthy();
  });

  it.each([['an empty field', null], ['a typed 0', '0']])('Z3: %s is saved as 0 by the next tap, so nobody is stuck', async (_name, text) => {
    const now = jest.spyOn(Date, 'now');
    const view = await open(PRESS);
    await tap(view, 'set-done-0-0');
    expect(view.getByText('0 / 3 sets')).toBeTruthy();
    if (text) await type(view, 'set-weight-0-0', text); // an answer: the very next tap saves it
    else now.mockReturnValue(Date.now() + 5000);
    expect(within(pill(view, 0, 0)).getByText('As planned')).toBeTruthy();
    await tap(view, 'set-done-0-0');
    expect(view.getByText('1 / 3 sets')).toBeTruthy();
  });

  it('Z4: two fast taps on the pill save nothing', async () => {
    jest.useFakeTimers(); // no time goes by between the two taps, however busy the machine
    const view = await open(PRESS);
    await tap(view, 'set-done-0-0');
    await tap(view, 'set-done-0-0');
    expect(view.getByText('0 / 3 sets')).toBeTruthy();
    expect(focused()).toEqual(['set-weight-0-0']); // open, and waiting for the number
  });

  it('Z5: a machine asks too', async () => {
    const view = await open(LEG_PRESS);
    await tap(view, 'set-done-0-0');
    expect(view.getByText('0 / 3 sets')).toBeTruthy();
  });

  it.each<[string, Row, unknown[]]>([
    ['a coach\'s own 0', { ...PRESS, weight: 0 }, []],
    ['a coach\'s weight', { ...PRESS, weight: 50 }, []],
    ['a last-time set at that place', PRESS, lastTime(PRESS.name, [40, 40, 40], [10, 10, 10])],
    ['a body-weight exercise', PULL_UP, []],
    ['a timed row', { ...PRESS, unit: 'seconds', reps: 40 }, []],
    ['a cardio machine', TREADMILL, []],
    ['an exercise whose equipment the phone does not know', UNKNOWN, []],
  ])('Z6: %s is done in one tap, as before', async (_name, row, history) => {
    mockHistory = history;
    const view = await open(row);
    if (history.length) await waitFor(() => expect(view.getAllByText(/Previous/).length).toBeGreaterThan(0));
    expect(view.queryByText('Add weight')).toBeNull();
    await tap(view, 'set-done-0-0');
    expect(view.getByText('1 / 3 sets')).toBeTruthy();
  });

  it('Z7: a body-weight exercise from the catalog is done in one tap while its equipment is still being read', async () => {
    (api.get as jest.Mock).mockImplementation(() => new Promise(() => undefined));
    const view = await open({ id: '0652', name: PULL_UP.name });
    expect(view.queryByText('Add weight')).toBeNull();
    await tap(view, 'set-done-0-0');
    expect(view.getByText('1 / 3 sets')).toBeTruthy();
  });

  it('Z8: the phone\'s clock set back an hour after "Add weight": the next tap still counts', async () => {
    const now = jest.spyOn(Date, 'now');
    const view = await open(PRESS);
    await tap(view, 'set-done-0-0');
    now.mockReturnValue(Date.now() - 3_600_000);
    await tap(view, 'set-done-0-0');
    expect(view.getByText('1 / 3 sets')).toBeTruthy();
  });
});

describe('3. the same weight again', () => {
  it('C1: 40 typed once and three ticks save 40, 40, 40', async () => {
    const view = await open(PRESS);
    await tap(view, 'set-done-0-0');
    await type(view, 'set-weight-0-0', '40');
    await type(view, 'set-reps-0-0', '12'); // the reps of one set are never the next set's
    for (const set of [0, 1, 2]) await tap(view, `set-done-0-${set}`);
    expect(view.getByText('3 / 3 sets')).toBeTruthy();
    expect((await finished(view))[0]).toMatchObject({ weight_per_set: [40, 40, 40], reps_per_set: [12, 10, 10] });
  });

  it('C2: a coach\'s weights stay when the client lifts more on set 1', async () => {
    const view = await open({ ...PRESS, weight: 50 });
    await type(view, 'set-weight-0-0', '60');
    for (const set of [0, 1, 2]) await tap(view, `set-done-0-${set}`);
    expect((await finished(view))[0]).toMatchObject({ weight_per_set: [60, 50, 50] });
  });

  it('C3: a coach\'s own 0 stays 0', async () => {
    const view = await open({ ...PRESS, weight: 0 });
    await type(view, 'set-weight-0-0', '25');
    for (const set of [0, 1, 2]) await tap(view, `set-done-0-${set}`);
    expect((await finished(view))[0]).toMatchObject({ weight_per_set: [25, 0, 0] });
  });

  it('C4: a number typed on a later set stays, and the set after it takes set 1\'s; decimals too', async () => {
    const view = await open(PRESS);
    await tap(view, 'set-value-0-1');
    await type(view, 'set-weight-0-1', '30');
    await type(view, 'set-weight-0-0', '17.5');
    await tap(view, 'set-done-0-0');
    expect(view.getByLabelText('Set 3, 17.5 pounds, 10 reps. Change the numbers')).toBeTruthy();
    await tap(view, 'set-done-0-1');
    await tap(view, 'set-done-0-2');
    expect((await finished(view))[0]).toMatchObject({ weight_per_set: [17.5, 30, 17.5] });
  });

  it('C5: last time\'s own ladder stays; only a set last time did not have takes the weight filled in the same tap', async () => {
    mockHistory = lastTime(PRESS.name, [40, 45], [10, 8]);
    const view = await open(PRESS);
    await waitFor(() => expect(view.getByLabelText('Set 2, 45 pounds, 10 reps. Change the numbers')).toBeTruthy());
    await tap(view, 'set-done-0-0'); // the blank is filled from last time (40) by this tap
    expect(view.getByTestId('set-weight-0-1').props).toMatchObject({ value: '', placeholder: '45' });
    expect(view.getByLabelText('Set 3, 40 pounds, 10 reps. Change the numbers')).toBeTruthy();
    await tap(view, 'set-done-0-1');
    await tap(view, 'set-done-0-2');
    expect((await finished(view))[0]).toMatchObject({ weight_per_set: [40, 45, 40], reps_per_set: [10, 10, 10] });
  });

  it('C6: an earlier set, the other exercise of a superset, a body-weight set and a timed set are not touched', async () => {
    const view = await open(
      { ...PRESS, superset: 'a' }, { ...LEG_PRESS, superset: 'a' }, { ...PULL_UP }, { ...PRESS, unit: 'seconds', reps: 40 },
    );
    for (const at of [2, 3]) await tap(view, `exercise-waiting-${at}`); // the superset is one open card (LOGGER-SUPERSET-M)
    await tap(view, 'set-value-0-1');
    await type(view, 'set-weight-0-1', '40');
    await tap(view, 'set-done-0-1');
    const read = (at: number, set: number) => view.getByTestId(`set-value-${at}-${set}`).props.accessibilityLabel;
    expect(view.getByTestId('set-weight-0-0').props.value).toBe('');
    expect(read(0, 2)).toBe(`${PRESS.name}, set 3, 40 pounds, 10 reps. Change the numbers`);
    expect(read(1, 2)).toBe(`${LEG_PRESS.name}, set 3, 0 pounds, 10 reps. Change the numbers`);
    for (const at of [2, 3]) {
      await tap(view, `set-value-${at}-0`);
      await type(view, `set-weight-${at}-0`, '20');
      await tap(view, `set-done-${at}-0`);
    }
    expect(read(2, 2)).toBe('Set 3, body weight, 10 reps. Change the numbers');
    expect(read(3, 2)).toBe('Set 3, 0 pounds, 40 seconds. Change the numbers');
  });

  it('C7: a set added or removed before the tick, and an un-tick afterwards, keep every number', async () => {
    const view = await open({ ...PRESS, sets: 2 });
    await act(async () => { fireEvent.press(view.getByText('Add set')); });
    await tap(view, 'set-value-0-1');
    await tap(view, 'remove-set-0-1');
    await act(async () => { fireEvent.press(view.getByText('Add set')); });
    await type(view, 'set-weight-0-0', '40');
    await tap(view, 'set-done-0-0');
    await tap(view, 'set-done-0-0'); // un-done again
    expect(view.getByTestId('set-weight-0-0').props.value).toBe('40');
    expect(view.getByLabelText('Set 2, 40 pounds, 10 reps. Change the numbers')).toBeTruthy();
    expect(view.getByLabelText('Set 3, 40 pounds, 10 reps. Change the numbers')).toBeTruthy();
  });

  it('C8: a set done at 0 stays 0 when an earlier set is done with a weight afterwards', async () => {
    const view = await open(PRESS);
    await tap(view, 'set-done-0-2');
    await type(view, 'set-weight-0-2', '0');
    await tap(view, 'set-done-0-2');
    await type(view, 'set-weight-0-0', '40');
    await tap(view, 'set-done-0-0');
    await tap(view, 'set-done-0-1');
    expect((await finished(view))[0]).toMatchObject({ weight_per_set: [40, 40, 0] });
  });
});

describe('3b. a weight that was carried over follows the set it came from', () => {
  /** The number set `set` offers, whether it is a text row or the next set's fields. */
  const reads = (view: View, set: number) => {
    const field = view.queryByTestId(`set-weight-0-${set}`);
    return field ? field.props.value || field.props.placeholder
      : /, ([\d.]+) pounds/.exec(view.getByTestId(`set-value-0-${set}`).props.accessibilityLabel)?.[1];
  };
  const all = (view: View) => view.getAllByTestId(/^set-row-0-/).map((_row, set) => reads(view, set));
  /** A done set's numbers opened, one retyped, and the tick that closes them. */
  const correct = async (view: View, set: number, text: string) => {
    await tap(view, `set-value-0-${set}`);
    await type(view, `set-weight-0-${set}`, text);
    await tap(view, `set-done-0-${set}`);
  };
  /** Set 1 typed and done; the later sets that hold no number take it. */
  const firstSet = async (text: string, row: Row = PRESS) => {
    const view = await open(row);
    await type(view, 'set-weight-0-0', text);
    await tap(view, 'set-done-0-0');
    return view;
  };
  /** Last time's workout still on its way; the returned call lets it arrive. */
  const slowHistory = () => {
    let arrive: (value: unknown) => void = () => undefined;
    (workoutApi.getAll as jest.Mock).mockImplementationOnce(() => new Promise((resolve) => { arrive = resolve; }));
    return (weights: number[]) => act(async () => { arrive({ data: lastTime(PRESS.name, weights, weights.map(() => 10)) }); });
  };

  it('M1: 400 typed for 40, done, then corrected to 40: the later sets read 40, and Finish sends 40, 40, 40', async () => {
    const view = await firstSet('400');
    expect(all(view)).toEqual(['400', '400', '400']);
    await correct(view, 0, '40');
    expect(all(view)).toEqual(['40', '40', '40']);
    for (const set of [1, 2]) await tap(view, `set-done-0-${set}`);
    expect((await finished(view))[0]).toMatchObject({ weight_per_set: [40, 40, 40] });
  });

  it('M2: the same after an un-tick, a new number and a tick; the next set never offers the old one, not even before the tick', async () => {
    const view = await firstSet('400');
    await tap(view, 'set-done-0-0');
    await type(view, 'set-weight-0-0', '42.5');
    expect(all(view)).toEqual(['42.5', '42.5', '42.5']);
    await tap(view, 'set-done-0-0');
    expect(all(view)).toEqual(['42.5', '42.5', '42.5']);
  });

  it('M3: a weight typed on a later set, the same number too, and a done set keep theirs', async () => {
    const view = await firstSet('40', { ...PRESS, sets: 5 });
    await tap(view, 'set-done-0-1'); // done with the carried 40
    await type(view, 'set-weight-0-2', '40'); // typed by the client: the same number, now the set's own
    await tap(view, 'set-value-0-3');
    await type(view, 'set-weight-0-3', '30');
    await correct(view, 0, '45');
    expect(all(view)).toEqual(['45', '40', '40', '30', '45']);
    await tap(view, 'set-done-0-1'); // un-done: still the client's 40
    await correct(view, 0, '50');
    expect(all(view)).toEqual(['50', '40', '40', '30', '50']);
  });

  it('M4: the coach\'s own 0 and the coach\'s weights stay through a correction', async () => {
    const zero = await firstSet('25', { ...PRESS, weight: 0 });
    await correct(zero, 0, '30');
    expect(all(zero)).toEqual(['30', '0', '0']);
    await cleanup();
    const fifty = await firstSet('60', { ...PRESS, weight: 50 });
    await correct(fifty, 0, '65');
    expect(all(fifty)).toEqual(['65', '50', '50']);
  });

  it('M5: last time\'s numbers that arrive after the tick take the place of the carried ones, not of a typed or a done one', async () => {
    const arrive = slowHistory();
    const view = await firstSet('40', { ...PRESS, sets: 5 });
    await tap(view, 'set-done-0-1');
    await type(view, 'set-weight-0-2', '35');
    await tap(view, 'set-done-0-2');
    expect(all(view)).toEqual(['40', '40', '35', '40', '40']);
    await arrive([60, 65, 70, 75]);
    expect(all(view)).toEqual(['40', '40', '35', '75', '40']); // set 5 is one last time did not have
    await correct(view, 0, '42');
    expect(all(view)).toEqual(['42', '40', '35', '75', '42']);
    for (const set of [3, 4]) await tap(view, `set-done-0-${set}`);
    expect((await finished(view))[0]).toMatchObject({ weight_per_set: [42, 40, 35, 75, 42] });
  });

  it('M6: the workout closed and opened again: the carried sets still follow a correction, and take last time\'s numbers late', async () => {
    jest.useFakeTimers();
    let view = await firstSet('400', { ...PRESS, sets: 4 });
    await type(view, 'set-weight-0-1', '30');
    const written = () => (saveActiveWorkoutSession as jest.Mock).mock.calls.at(-1)?.[1];
    await pass(AUTOSAVE);
    expect(written()?.sessionExercises[0].sets[1].weight).toBe(30);
    (loadActiveWorkoutSession as jest.Mock).mockResolvedValueOnce(
      { session: JSON.parse(JSON.stringify({ ...written(), updatedAtMs: Date.now() })), isStale: false });
    await cleanup();
    const arrive = slowHistory();
    view = await open({ ...PRESS, sets: 4 });
    expect(all(view)).toEqual(['400', '30', '400', '400']);
    await correct(view, 0, '40');
    expect(all(view)).toEqual(['40', '30', '40', '40']);
    await arrive([50, 50, 55]);
    expect(all(view)).toEqual(['40', '30', '55', '40']);
  });

  it('M7: with a set removed or added, each set still follows the one its number came from', async () => {
    const view = await open({ ...PRESS, sets: 4 });
    await tap(view, 'set-value-0-1');
    await type(view, 'set-weight-0-1', '400');
    await tap(view, 'set-done-0-1');
    await tap(view, 'remove-set-0-0'); // the set the number came from is set 1 now
    await act(async () => { fireEvent.press(view.getByText('Add set')); });
    expect(all(view)).toEqual(['400', '400', '400', '400']);
    await correct(view, 0, '40');
    expect(all(view)).toEqual(['40', '40', '40', '40']);
    await tap(view, 'set-value-0-0');
    await tap(view, 'remove-set-0-0'); // a done set asks first
    const ask = (Alert.alert as jest.Mock).mock.calls.find((c) => c[0] === 'Remove set 1?');
    await act(async () => { ask[2].find((b: { text: string }) => b.text === 'Remove').onPress(); });
    await type(view, 'set-weight-0-0', '60');
    expect(all(view)).toEqual(['60', '40', '40']); // the set their number came from is gone: the numbers stay
  });
});

describe('4. the screen stays on while the client trains', () => {
  const MINUTE = 60_000;

  it('A1: on in front, off when another tab or page is in front, on again on the way back, off after leaving', async () => {
    const view = await open({ ...PRESS, weight: 40 });
    expect(screenStaysOn()).toBe(true);
    await act(async () => { mockListeners.blur?.(); });
    expect(screenStaysOn()).toBe(false);
    await act(async () => { mockListeners.focus?.(); });
    expect(screenStaysOn()).toBe(true);
    await view.unmount();
    expect(screenStaysOn()).toBe(false);
  });

  it('A2: off on the summary, on again back in the logger', async () => {
    mockFlags.clientTrainV2 = true;
    const view = await open({ ...PRESS, weight: 40 });
    await tap(view, 'set-done-0-0');
    await tap(view, 'finish-workout');
    expect(view.getByTestId('workout-summary-c5')).toBeTruthy();
    expect(screenStaysOn()).toBe(false);
    await tap(view, 'summary-back');
    expect(screenStaysOn()).toBe(true);
  });

  it('A3: off after ten quiet minutes; a tick, a typed number and a note each turn it on; a running rest holds it', async () => {
    jest.useFakeTimers();
    const view = await open({ ...PRESS, weight: 40, rest: 0 }, { ...LEG_PRESS, weight: 90, rest: 12 * 60 });
    await pass(9 * MINUTE);
    expect(screenStaysOn()).toBe(true);
    await pass(MINUTE + 1000);
    expect(screenStaysOn()).toBe(false);
    await tap(view, 'set-done-0-0');
    expect(screenStaysOn()).toBe(true);
    await pass(6 * MINUTE);
    await type(view, 'set-weight-0-1', '45');
    await pass(6 * MINUTE);
    expect(screenStaysOn()).toBe(true); // ten minutes from the last change, not the first
    await pass(5 * MINUTE);
    expect(screenStaysOn()).toBe(false);
    await act(async () => { fireEvent.changeText(view.getByLabelText('Workout notes'), 'Shoulder felt fine'); });
    expect(screenStaysOn()).toBe(true);
    await tap(view, 'exercise-waiting-1');
    await tap(view, 'set-done-1-0'); // rests twelve minutes
    await pass(11 * MINUTE);
    expect(screenStaysOn()).toBe(true);
    await pass(2 * MINUTE);
    expect(view.queryByTestId('rest-timer')).toBeNull();
    expect(screenStaysOn()).toBe(true); // the rest ended a minute ago
    await pass(10 * MINUTE);
    expect(screenStaysOn()).toBe(false);
  }, 60_000);
});

describe('5. a set the client forgot to tick', () => {
  it('F1: the summary says unfinished sets are left out; with every set done the line is gone', async () => {
    mockFlags.clientTrainV2 = true;
    const view = await open({ ...PRESS, weight: 40, sets: 2 });
    await tap(view, 'set-done-0-0');
    await tap(view, 'finish-workout');
    expect(view.getByText('Unfinished sets will not be saved.')).toBeTruthy();
    await tap(view, 'summary-back');
    await tap(view, 'set-done-0-1');
    await tap(view, 'finish-workout');
    expect(view.getByTestId('summary-totals')).toBeTruthy();
    expect(view.queryByText('Unfinished sets will not be saved.')).toBeNull();
  });

  it('F2: not while it is being sent', async () => {
    mockFlags.clientTrainV2 = true;
    const view = await open({ ...PRESS, weight: 40, sets: 2 });
    await tap(view, 'set-done-0-0');
    await tap(view, 'finish-workout');
    expect(view.getByText('Unfinished sets will not be saved.')).toBeTruthy();
    await tap(view, 'send-to-coach');
    await waitFor(() => expect(mockCreate).toHaveBeenCalled());
    expect(view.queryByText('Unfinished sets will not be saved.')).toBeNull();
  });
});

describe('6. Save for later, when the logger did not close', () => {
  it('B1: the next set is saved and the next Back asks again', async () => {
    jest.useFakeTimers();
    const saved = saveActiveWorkoutSession as jest.Mock;
    const back = () => act(async () => { mockListeners.beforeRemove({ preventDefault: jest.fn(), data: { action: { type: 'GO_BACK' } } }); });
    const asked = () => (Alert.alert as jest.Mock).mock.calls.filter((c) => c[0] === 'Log this workout?');
    const view = await open({ ...PRESS, weight: 40 });
    await tap(view, 'set-done-0-0');
    await back();
    await act(async () => { asked()[0][2].find((b: { text: string }) => b.text === 'Save for later').onPress(); });
    expect(mockNavigation.dispatch).toHaveBeenCalledWith({ type: 'GO_BACK' }); // nobody closes the page here
    saved.mockClear();
    await tap(view, 'set-done-0-1');
    await pass(AUTOSAVE);
    expect(saved).toHaveBeenCalled();
    expect(saved.mock.calls.at(-1)[1].sessionExercises[0].sets.map((x: { completed: boolean }) => x.completed)).toEqual([true, true, false]);
    await back();
    expect(asked()).toHaveLength(2);
  });
});
