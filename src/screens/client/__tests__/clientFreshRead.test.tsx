/**
 * CLIENT-FRESH-READ-M: a client who opens a workout sees and starts the newest one, and a workout that is under way keeps
 * the exercises it began with. The real screens (Train, the workout's page, the missed-day card) over the app's own query
 * client, beside a pretend server that can be slow, silent, gone or changed between two reads.
 * Today is Wednesday 2026-11-25.
 */
import React from 'react';
import { AppState } from 'react-native';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const mockNavigate = jest.fn();
let mockFocused = true;
let mockAssignmentId = 'wed';
const mockVisits = new Set<() => void>();
jest.mock('../active-workout/line/lineSwitch', () => ({ LINE_PAGES: false })); // the page before "Line by line" (LINE-TESTS-MOVE-M)
jest.mock('@react-navigation/native', () => {
  const R = jest.requireActual('react');
  const navigate = (...a: unknown[]) => mockNavigate(...a);
  const navigation = { navigate, setParams: jest.fn(), addListener: () => () => undefined, getParent: () => ({ navigate }) };
  return {
    ...jest.requireActual('@react-navigation/native'),
    useNavigation: () => navigation,
    useRoute: () => ({ params: { assignmentId: mockAssignmentId } }),
    // Focus as React Navigation runs it: the effect runs while focused, again on each return, and cleans up on leaving.
    useFocusEffect: (cb: () => void | (() => void)) => {
      const [visit, setVisit] = R.useState(0);
      R.useEffect(() => {
        const bump = () => setVisit((n: number) => n + 1);
        mockVisits.add(bump);
        return () => { mockVisits.delete(bump); };
      }, []);
      R.useEffect(() => (mockFocused ? cb() : undefined), [cb, visit]);
    },
  };
});
jest.mock('../../../config/featureFlags', () => ({
  featureFlags: { ...jest.requireActual('../../../config/featureFlags').featureFlags, clientTrainV2: true, romanChat: false, clientTutorial: false },
}));
const mockUser = { id: 'client-a', role: 'client', coach_id: 'coach' };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => false }));
jest.mock('../../../components/coachless/JoinCoachState', () => ({ useClientNeedsCoach: () => false }));
jest.mock('../../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [{ coach_id: 'coach', name: 'Sam Rivera' }] }) }));
jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: () => new Promise(() => undefined) },
  workoutApi: { getRoutines: async () => ({ data: [] }), getAll: async () => ({ data: [] }) },
}));
const mockOne = jest.fn();
const mockList = jest.fn();
jest.mock('../../../api/workoutBuilderApi', () => ({
  workoutBuilderApi: { getMyAssignment: (id: string) => mockOne(id), listMyAssignments: () => mockList(), updateMyAssignment: jest.fn() },
}));
jest.mock('../../../offline', () => ({
  countQueuedWorkouts: async () => 0, pushQueuedWorkouts: async () => undefined, workoutSyncEvents: { on: jest.fn(), off: jest.fn() },
}));
jest.mock('../../../components/workout/RefusedWorkoutCard', () => () => null);
jest.mock('../../../components/tutorial/PlanExplanationCard', () => () => null);
jest.mock('../learn/CourseBanner', () => () => null);
jest.mock('../../../components/FadeInView', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('../../../ui/haptics/haptics.service', () => ({
  HapticService: { selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), success: jest.fn() },
}));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, useFonts: () => [true] }));

import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '../../../services/queryClient';
import { loadActiveWorkoutSession, saveActiveWorkoutSession } from '../../../storage/activeWorkoutSession';
import { routineSessionExercises } from '../../../utils/workout/workoutLogging';
import WorkoutAssignmentDetailScreen from '../WorkoutAssignmentDetailScreen';
import WorkoutScreen from '../WorkoutScreen';

const WED = '2026-11-25';
const row = (order: number, id: string, extra: Record<string, unknown> = {}) => ({
  exercise_external_id: id, order, sets: 4, reps_or_duration_seconds: 5, unit: 'reps', weight_lbs: 185, rest_seconds: 90,
  superset_group_id: null, notes: null, ...extra,
});
const day = (id: string, date: string, name: string, exercises: unknown[], extra: Record<string, unknown> = {}) => ({
  id, workout_plan_id: `p-${id}`, client_id: 'client-a', assigned_by_coach_id: 'coach', scheduled_for: `${date}T00:00:00.000Z`,
  completed_at: null, skipped_at: null, post_rpe: null, post_notes: null, snapshot_source: true, roman_adjusted_sets: [],
  snapshot: { plan_name: name, plan_type: 'strength' },
  workout_plan: { id: `p-${id}`, name, type: 'strength', duration_estimate_minutes: 50, exercises: [] }, exercises, ...extra,
});
type Day = ReturnType<typeof day>;
const SQUAT = 'barbell-back-squat';
/** The day as it was first read, and as the coach changed it since: another exercise, another count. */
const was = (id = 'wed', date = WED, extra = {}) => day(id, date, 'Full body A', [row(1, SQUAT), row(2, 'push-up', { weight_lbs: null })], extra);
const now = (id = 'wed', date = WED, extra = {}) => day(id, date, 'Full body A', [row(1, SQUAT, { sets: 3 }), row(2, 'pull-up', { weight_lbs: null })], extra);

/** The pretend server: what it holds, how long an answer takes, and how it fails. */
const server: { rows: Day[]; delay: number; silent: boolean; error: unknown } = { rows: [], delay: 0, silent: false, error: null };
const refusal = (status: number) => ({ response: { status } });
const NO_CONNECTION = { isAxiosError: true, message: 'Network Error' };
const answer = (value: () => unknown) => new Promise((resolve, reject) => {
  if (server.silent) return;
  setTimeout(() => {
    if (server.error) { reject(server.error); return; }
    try { resolve(value()); } catch (e) { reject(e); }
  }, server.delay);
});
const pass = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const wrap = (node: React.ReactElement) => render(<QueryClientProvider client={queryClient}>{node}</QueryClientProvider>);

/** What the phone holds of an earlier read, a minute old. */
const phoneHas = (rows: Day[]) => {
  queryClient.setQueryData(['assignments', 'me'], rows, { updatedAt: Date.now() - 60_000 });
  rows.forEach((r) => queryClient.setQueryData(['assignments', r.id], r, { updatedAt: Date.now() - 60_000 }));
};
let appState: Array<(s: string) => void> = [];
const leave = () => act(async () => { mockFocused = false; mockVisits.forEach((v) => v()); await jest.advanceTimersByTimeAsync(1); });
const comeBack = () => act(async () => { mockFocused = true; mockVisits.forEach((v) => v()); await jest.advanceTimersByTimeAsync(1); });
const appToFront = () => act(async () => { appState.forEach((l) => l('active')); await jest.advanceTimersByTimeAsync(1); });

type Params = { exercises: string; assignmentId?: string; routineName?: string; resume?: boolean; logDay?: string };
/** The params of every workout opened so far, by any of the three doors. */
const opened = (): Params[] => mockNavigate.mock.calls.flatMap(([, p]) => (p?.exercises ? [p] : p?.screen === 'ActiveWorkout' ? [p.params] : []));
const seeds = (p: Params) => JSON.parse(p.exercises).map((e: { exerciseId: string; sets: number }) => `${e.exerciseId} ${e.sets}`);
const OLD = [`${SQUAT} 4`, 'push-up 4'];
const NEW = [`${SQUAT} 3`, 'pull-up 4'];
const GONE = 'This workout is no longer on your plan.';

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(`${WED}T12:00:00`) });
  mockNavigate.mockReset();
  mockFocused = true;
  mockAssignmentId = 'wed';
  appState = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
    appState.push(handler as (s: string) => void);
    return { remove: () => { appState = appState.filter((l) => l !== handler); } } as ReturnType<typeof AppState.addEventListener>;
  });
  Object.assign(server, { rows: [now()], delay: 0, silent: false, error: null });
  mockList.mockReset().mockImplementation(() => answer(() => server.rows));
  mockOne.mockReset().mockImplementation((id: string) => answer(() => {
    const found = server.rows.find((r) => r.id === id);
    if (!found) throw refusal(404);
    return { data: found };
  }));
  await AsyncStorage.clear();
});
afterEach(async () => {
  await cleanup();
  queryClient.clear();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('a: the newest workout is read', () => {
  it('the page opened twice within five minutes reads twice, and shows the new numbers', async () => {
    server.rows = [was()];
    const first = await wrap(<WorkoutAssignmentDetailScreen />);
    await pass(1);
    expect(first.getByText(/^4 sets × 5 reps · 185 lb/)).toBeTruthy();
    await first.unmount();
    server.rows = [now()];
    await pass(60_000);
    const again = await wrap(<WorkoutAssignmentDetailScreen />);
    await pass(1);
    expect(mockOne).toHaveBeenCalledTimes(2);
    expect(again.getByText(/^3 sets × 5 reps · 185 lb/)).toBeTruthy();
    expect(again.getByText('Pull Up')).toBeTruthy();
  });

  it.each([['back from another page', async () => { await leave(); server.rows = [now()]; await comeBack(); }],
    ['the app comes to the front', async () => { server.rows = [now()]; await appToFront(); }]])('the open page reads again: %s', async (_how, happens) => {
    server.rows = [was()];
    const view = await wrap(<WorkoutAssignmentDetailScreen />);
    await pass(1);
    await happens();
    await pass(1);
    expect(mockOne).toHaveBeenCalledTimes(2);
    expect(view.getByText(/^3 sets × 5 reps · 185 lb/)).toBeTruthy();
  });

  it('a read of the page that is under way is joined, not started again', async () => {
    phoneHas([was()]);
    server.delay = 3000;
    await wrap(<WorkoutAssignmentDetailScreen />);
    await pass(500);
    await leave();
    await comeBack();
    await appToFront();
    expect(mockOne).toHaveBeenCalledTimes(1);
    await pass(3000);
    await appToFront();
    expect(mockOne).toHaveBeenCalledTimes(2);
  });

  it('the phone\'s clock was set back since the last read: the page is read all the same', async () => {
    queryClient.setQueryData(['assignments', 'wed'], was(), { updatedAt: Date.now() + 3_600_000 });
    const view = await wrap(<WorkoutAssignmentDetailScreen />);
    await pass(1);
    expect(mockOne).toHaveBeenCalledTimes(1);
    expect(view.getByText(/^3 sets × 5 reps · 185 lb/)).toBeTruthy();
  });

  it('another workout takes the place of the open one: it is read too, once, also a minute after its last read', async () => {
    const thu = '2026-11-26';
    phoneHas([was(), was('thu', thu)]);
    server.rows = [now(), now('thu', thu)];
    const view = await wrap(<WorkoutAssignmentDetailScreen />);
    await pass(1);
    server.delay = 500;
    mockAssignmentId = 'thu';
    await view.rerender(<QueryClientProvider client={queryClient}><WorkoutAssignmentDetailScreen /></QueryClientProvider>);
    await pass(1);
    expect(mockOne.mock.calls).toEqual([['wed'], ['thu']]);
    expect(view.getByText(/^4 sets × 5 reps · 185 lb/)).toBeTruthy(); // the kept one stands there until the answer
    await appToFront();
    await pass(500);
    expect(view.getByText(/^3 sets × 5 reps · 185 lb/)).toBeTruthy();
    expect(mockOne.mock.calls).toEqual([['wed'], ['thu']]);
  });

  it('Train reads on its first opening, once, and shows the new numbers', async () => {
    phoneHas([was()]);
    const view = await wrap(<WorkoutScreen />);
    await pass(1);
    expect(mockList).toHaveBeenCalledTimes(1);
    expect(view.getByText('3 × 5 · 185 lb')).toBeTruthy();
  });

  it.each([['nothing', []], ['an old list', [was()]]])('Train with %s on the phone reads once, and joins that read when it is opened again', async (_what, rows) => {
    if (rows.length) queryClient.setQueryData(['assignments', 'me'], rows, { updatedAt: Date.now() - 3_600_000 });
    server.delay = 3000;
    await wrap(<WorkoutScreen />);
    await pass(500);
    await leave();
    await comeBack();
    await appToFront();
    expect(mockList).toHaveBeenCalledTimes(1);
  });
});

describe('b: nothing jumps', () => {
  const spinner = (view: Awaited<ReturnType<typeof wrap>>) => view.getByTestId('assignment-detail-scroll').props.refreshControl.props;

  it('a read that fails keeps the workout that is there: no line, no spinner, Start stays', async () => {
    phoneHas([was()]);
    Object.assign(server, { delay: 100, error: refusal(500) });
    const view = await wrap(<WorkoutAssignmentDetailScreen />);
    const shown = () => {
      expect(view.getByText('Back Squat')).toBeTruthy();
      expect(view.queryByText('This workout did not load.')).toBeNull();
      expect(view.getByTestId('assignment-start')).toBeTruthy();
      expect(spinner(view).refreshing).toBe(false);
    };
    await pass(50);
    shown();
    await pass(20_000);
    expect(mockOne).toHaveBeenCalledTimes(3);
    shown();
  });

  it('the spinner shows for a pull by hand, until the answer', async () => {
    phoneHas([was()]);
    const view = await wrap(<WorkoutAssignmentDetailScreen />);
    await pass(1);
    server.delay = 1000;
    await act(async () => { void spinner(view).onRefresh(); await jest.advanceTimersByTimeAsync(1); });
    expect(spinner(view).refreshing).toBe(true);
    await pass(1000);
    expect(spinner(view).refreshing).toBe(false);
    await leave();
    await comeBack();
    expect(spinner(view).refreshing).toBe(false);
  });

  it('a workout never loaded keeps its error line while it is read again, and Try again joins that read', async () => {
    Object.assign(server, { error: refusal(500) });
    const view = await wrap(<WorkoutAssignmentDetailScreen />);
    await pass(5000);
    expect(view.getByText('This workout did not load.')).toBeTruthy();
    Object.assign(server, { delay: 1000, error: null });
    await leave();
    await comeBack();
    expect(view.getByText('This workout did not load.')).toBeTruthy();
    await fireEvent.press(view.getByTestId('assignment-retry'));
    expect(view.getByText('Loading')).toBeTruthy();
    expect(mockOne).toHaveBeenCalledTimes(4); // three tries, then the one read that coming back began
    await pass(1010);
    expect(view.getByText('Pull Up')).toBeTruthy();
  });

  it.each([['opened before', true], ['never opened on this phone', false]])('a workout the coach took off says so (%s): no Start, no Try again', async (_when, known) => {
    if (known) phoneHas([was()]);
    server.rows = [];
    const view = await wrap(<WorkoutAssignmentDetailScreen />);
    const gone = () => {
      expect(view.getByText(GONE)).toBeTruthy();
      expect(view.queryByTestId('assignment-start')).toBeNull();
      expect(view.queryByText('Try again')).toBeNull();
      expect(view.queryByText(/did not load|connection/)).toBeNull();
      expect(view.queryByText('Back Squat')).toBeNull();
    };
    await pass(1); // the first answer says it; the app's two more tries change nothing
    gone();
    await pass(10_000);
    gone();
    server.delay = 1000;
    await leave();
    await comeBack();
    gone();
    // Put back on the plan: the next read brings it.
    await pass(10_000);
    server.rows = [now()];
    await appToFront();
    await pass(1000);
    expect(view.getByText('Pull Up')).toBeTruthy();
    expect(view.queryByText(GONE)).toBeNull();
  });
});

describe('b: a workout that is gone leaves the phone at that answer', () => {
  const fri = '2026-11-27';
  /** The page is opened with yesterday's copy on the phone, and the server says that the workout is gone. */
  const openedAndGone = async () => {
    phoneHas([was(), was('fri', fri)]);
    server.rows = [was('fri', fri)];
    const view = await wrap(<WorkoutAssignmentDetailScreen />);
    await pass(1);
    expect(view.getByText(GONE)).toBeTruthy();
    return view;
  };

  it.each([['at the first answer', 0], ['after the last try', 10_000]])('opened again without a connection, %s: no Start, and it does not come back', async (_when, later) => {
    const view = await openedAndGone();
    await pass(later);
    await view.unmount();
    server.error = NO_CONNECTION;
    for (let time = 0; time < 3; time += 1) {
      const again = await wrap(<WorkoutAssignmentDetailScreen />);
      for (const ms of [1, 1000, 20_000]) {
        await pass(ms);
        expect(again.queryByTestId('assignment-start')).toBeNull();
        expect(again.queryByText('Back Squat')).toBeNull();
      }
      // Opened again in the same second, the page goes on with the read that said so; a new read has no answer.
      expect(again.getByText(later === 0 && time === 0 ? GONE : 'This workout did not load.')).toBeTruthy();
      await again.unmount();
    }
  });

  it('Train without a connection does not offer it either; the other workouts stay, as old as they were', async () => {
    const age = Date.now() - 60_000;
    await (await openedAndGone()).unmount();
    expect(queryClient.getQueryState(['assignments', 'me'])).toMatchObject({ dataUpdatedAt: age, data: [{ id: 'fri' }] });
    expect(queryClient.getQueryData(['assignments', 'fri'])).toBeTruthy();
    server.error = NO_CONNECTION;
    const train = await wrap(<WorkoutScreen />);
    await pass(20_000);
    // TRAIN-DONE: Friday's is the next one, a quiet row that opens its page; Train starts nothing in today's place.
    expect(train.queryByTestId('train-start')).toBeNull();
    await fireEvent.press(train.getByTestId('train-next'));
    expect(mockNavigate).toHaveBeenLastCalledWith('WorkoutAssignmentDetail', { assignmentId: 'fri' });
  });

  it('sets already entered stay, and Train still resumes that workout', async () => {
    const exercisesJson = JSON.stringify([{ exerciseId: SQUAT, exerciseName: 'Back Squat', sets: 4, reps: 5, restSec: 90 }]);
    const sessionExercises = routineSessionExercises(exercisesJson);
    sessionExercises[0].sets[0].completed = true;
    await saveActiveWorkoutSession('client-a', {
      startedAtMs: Date.now() - 600_000, routineName: 'Full body A', exercisesJson, assignmentId: 'wed', idempotencyKey: 'key-1', sessionExercises,
    });
    const before = await loadActiveWorkoutSession('client-a');
    await (await openedAndGone()).unmount();
    await pass(10_000);
    expect((await loadActiveWorkoutSession('client-a'))?.session).toEqual(before?.session);
    server.error = NO_CONNECTION;
    const train = await wrap(<WorkoutScreen />);
    await pass(1);
    await fireEvent.press(train.getByTestId('workout-resume-card'));
    expect(opened()).toMatchObject([{ assignmentId: 'wed', exercises: exercisesJson, resume: true }]);
  });

  it('a read that fails for another reason keeps the copy on the phone', async () => {
    phoneHas([was()]);
    server.error = refusal(500);
    await (await wrap(<WorkoutAssignmentDetailScreen />)).unmount();
    await pass(20_000);
    server.error = NO_CONNECTION;
    const again = await wrap(<WorkoutAssignmentDetailScreen />);
    await pass(20_000);
    expect(again.getByTestId('assignment-start')).toBeTruthy();
    expect(queryClient.getQueryData(['assignments', 'me'])).toHaveLength(1);
  });
});

/** Each door to a coach's workout: the page it is on, its button, and the id of the workout behind it. */
const DOORS: Array<[string, () => React.ReactElement, string, string, string]> = [
  ['Train', () => <WorkoutScreen />, 'train-start', 'wed', WED],
  ['the page', () => <WorkoutAssignmentDetailScreen />, 'assignment-start', 'wed', WED],
  ['"Log it for Monday"', () => <WorkoutScreen />, 'missed-log', 'mon', '2026-11-23'],
];

describe.each(DOORS)('c: Start waits, but not long: %s', (door, page, button, id, date) => {
  const busy = (view: Awaited<ReturnType<typeof wrap>>) => view.getByTestId(button).props.accessibilityState;
  beforeEach(() => { phoneHas([was(id, date)]); server.rows = [now(id, date)]; });
  /** The page with yesterday's copy, a read under way, and one tap on its button. */
  const tapped = async () => {
    const view = await wrap(page());
    await pass(1);
    await fireEvent.press(view.getByTestId(button));
    return view;
  };

  it('an answer after one second: the new exercises start, and the button is busy until then', async () => {
    server.delay = 1000;
    const view = await tapped();
    expect(opened()).toEqual([]);
    expect(busy(view)).toMatchObject({ disabled: true, busy: true });
    await pass(1000);
    expect(opened().map(seeds)).toEqual([NEW]);
    expect(opened()[0]).toMatchObject({ assignmentId: id, routineName: 'Full body A', ...(id === 'mon' ? { logDay: '2026-11-23' } : {}) });
    expect(opened()[0].resume).toBeUndefined();
  });

  it('an answer after five seconds: the exercises on the phone start after two, once', async () => {
    server.delay = 5000;
    await tapped();
    await pass(1998);
    expect(opened()).toEqual([]);
    await pass(2);
    expect(opened().map(seeds)).toEqual([OLD]);
    await pass(5000);
    expect(opened()).toHaveLength(1);
  });

  it('no connection, a read that failed once, or no read at all: at once', async () => {
    server.error = NO_CONNECTION;
    const offline = await tapped();
    expect(opened().map(seeds)).toEqual([OLD]);
    await offline.unmount();
    await pass(20_000);
    mockNavigate.mockClear();
    server.error = null;
    const view = await wrap(page());
    await pass(1);
    await fireEvent.press(view.getByTestId(button));
    expect(opened().map(seeds)).toEqual([NEW]);
  });

  it('a first try that fails while a tap waits: the exercises on the phone start then', async () => {
    Object.assign(server, { delay: 700, error: refusal(503) });
    await tapped();
    await pass(690);
    expect(opened()).toEqual([]);
    await pass(10);
    expect(opened().map(seeds)).toEqual([OLD]);
  });

  it('two taps start one workout', async () => {
    server.delay = 1000;
    const view = await tapped();
    await fireEvent.press(view.getByTestId(button));
    await pass(3000);
    expect(opened()).toHaveLength(1);
  });

  it.each([
    ['done', () => [now(id, date, { completed_at: `${WED}T11:00:00.000Z` })]],
    ['gone', () => []],
  ])('the answer says it is %s: nothing opens, then or later', async (_what, rows) => {
    server.delay = 1000;
    const view = await tapped();
    server.rows = rows() as Day[];
    await pass(10_000);
    expect(opened()).toEqual([]);
    expect(view.queryByTestId(button)).toBeNull();
  });

  it('the page left while it waits: nothing opens', async () => {
    server.delay = 1000;
    await tapped();
    await leave();
    await pass(5000);
    expect(opened()).toEqual([]);
  });

  if (door !== 'the page') {
    it('another workout comes first now: the one that was tapped starts, never the other', async () => {
      server.delay = 1000;
      const view = await tapped();
      const first = id === 'mon' ? day('tue', '2026-11-24', 'Pull day', [row(1, 'chin-up')]) : day('new', '2026-11-25', 'Pull day', [row(1, 'chin-up')]);
      server.rows = [first, now(id, id === 'mon' ? date : '2026-11-26')];
      await pass(1000);
      expect(opened().map((p) => [p.assignmentId, seeds(p)])).toEqual([[id, NEW]]);
      expect(view.getByText(/Pull day/)).toBeTruthy();
    });
  }
});

it.each(DOORS.slice(0, 2))('c: "Resume workout" never waits: %s', async (_door, page, button) => {
  phoneHas([was()]);
  const exercisesJson = JSON.stringify([{ exerciseId: SQUAT, exerciseName: 'Back Squat', sets: 4, reps: 5, restSec: 90 }]);
  const sessionExercises = routineSessionExercises(exercisesJson);
  sessionExercises[0].sets[0].completed = true;
  await saveActiveWorkoutSession('client-a', {
    startedAtMs: Date.now() - 600_000, routineName: 'Full body A', exercisesJson, assignmentId: 'wed', idempotencyKey: 'key-1', sessionExercises,
  });
  server.silent = true;
  const view = await wrap(page());
  await pass(1);
  expect(view.getByText('Resume workout')).toBeTruthy();
  await fireEvent.press(view.getByTestId(button));
  expect(opened()).toHaveLength(1);
});

/** Starts the workout by a door and leaves it on the phone; `entered` ticks the first set, as a client who trains does. */
const startFrom = async (page: () => React.ReactElement, button: string, entered: boolean) => {
  const view = await wrap(page());
  await pass(1);
  await fireEvent.press(view.getByTestId(button));
  await pass(1);
  const params = opened()[0];
  await view.unmount();
  await phoneKeeps(params.exercises, entered, params.assignmentId);
  mockNavigate.mockClear();
  return params.exercises;
};
const phoneKeeps = async (exercisesJson: string, entered: boolean, assignmentId = 'wed') => {
  const sessionExercises = routineSessionExercises(exercisesJson);
  if (entered) sessionExercises[0].sets[0].completed = true;
  await saveActiveWorkoutSession('client-a', {
    startedAtMs: Date.now() - 600_000, routineName: 'Full body A', exercisesJson, assignmentId, idempotencyKey: 'key-1', sessionExercises,
  });
};

describe.each([
  ['Train', () => <WorkoutScreen />, 'train-start', /^train-block-/, /adjusted$|reason$/],
  ['the page', () => <WorkoutAssignmentDetailScreen />, 'assignment-start', /^assignment-row-/, /^assignment-adjusted-/],
] as Array<[string, () => React.ReactElement, string, RegExp, RegExp]>)('d and e: a started workout on %s', (door, page, button, rows, marks) => {
  const label = (view: Awaited<ReturnType<typeof wrap>>) => view.getByTestId(button).props.accessibilityLabel;
  const began = [
    row(1, SQUAT, { notes: 'Pause at the bottom.' }),
    row(2, 'push-up', { weight_lbs: null, superset_group_id: 'g1', sets: 3 }), row(3, 'plank', { weight_lbs: null, superset_group_id: 'g1', sets: 3, unit: 'seconds', reps_or_duration_seconds: 45 }),
  ];

  it('something entered, then a change: the exercises it began with, supersets too and no mark, and Resume opens them', async () => {
    server.rows = [day('wed', WED, 'Full body A', began)];
    const json = await startFrom(page, button, true);
    server.rows = [now('wed', WED, { roman_adjusted_sets: [{ order: 1, sets: 3, sets_before: 4, client_reason: 'Easy week.' }] })];
    const view = await wrap(page());
    await pass(1);
    expect(label(view)).toBe('Resume workout');
    expect(view.queryByText(/Pull Up/)).toBeNull();
    expect(view.getByText(/^3 exercises| 3 exercises/)).toBeTruthy();
    expect(view.getByText('Push Up + Plank')).toBeTruthy(); // one block, as it began
    // LOGGER-SUPERSET-M: the page says the superset's one rest over its rows.
    expect(view.getByText(door === 'Train' ? 'Superset · 3 rounds' : 'Superset · 3 rounds · rest 1:30')).toBeTruthy();
    // CLIENT-SEES-CHANGE-M: Train has no note card while the newest exercises are others; the page's rows keep their notes.
    expect(view.queryAllByText('Pause at the bottom.')).toHaveLength(door === 'Train' ? 0 : 1);
    expect(view.getAllByTestId(rows)).toHaveLength(door === 'Train' ? 2 : 3);
    if (door === 'the page') {
      expect(view.getByText('4 sets × 5 reps · 185 lb · rest 1:30')).toBeTruthy();
      expect(view.getByText('3 sets × 45 sec')).toBeTruthy();
    } else expect(view.getByText('4 × 5 · 185 lb')).toBeTruthy();
    expect(view.queryAllByTestId(marks).map((e) => e.props.testID)).toEqual([]);
    expect(view.queryByText(/adjusted today|Changed by|Updated by your coach|Easy week/)).toBeNull();
    await fireEvent.press(view.getByTestId(button));
    expect(opened()).toEqual([expect.objectContaining({ exercises: json, resume: true, assignmentId: 'wed', routineName: 'Full body A' })]);
    // The workout is finished: the newest shows again.
    await leave();
    await AsyncStorage.clear();
    await comeBack();
    await pass(1);
    expect(label(view)).toBe('Start workout');
    expect(view.getByText('Pull Up')).toBeTruthy();
  });

  it('nothing entered, then a change: no workout in progress, and Start opens the newest', async () => {
    server.rows = [was()];
    await startFrom(page, button, false);
    server.rows = [now()];
    const view = await wrap(page());
    await pass(1);
    expect(label(view)).toBe('Start workout');
    expect(view.getByText('Pull Up')).toBeTruthy();
    expect(view.queryByTestId('workout-resume-card')).toBeNull();
    await fireEvent.press(view.getByTestId(button));
    expect(opened().map(seeds)).toEqual([NEW]);
    expect(opened()[0].resume).toBeUndefined();
  });

  it('nothing entered and nothing changed: Resume, back into the same workout', async () => {
    server.rows = [was()];
    const json = await startFrom(page, button, false);
    server.rows = [was('wed', WED, { exercises: was().exercises.map((e) => ({ ...(e as object), notes: 'A new note.' })) })];
    const view = await wrap(page());
    await pass(1);
    expect(label(view)).toBe('Resume workout');
    expect(view.getAllByText('A new note.').length).toBeGreaterThan(0); // the newest rows: only the note is another
    if (door === 'Train') expect(view.getByTestId('workout-resume-card')).toBeTruthy();
    await fireEvent.press(view.getByTestId(button));
    expect(opened()).toEqual([expect.objectContaining({ exercises: json, resume: true })]);
  });
});

it('d: under way, the page reads the names and the rest it began with: a rest the coach left empty is not written', async () => {
  server.rows = [day('wed', WED, 'Full body A', [row(1, SQUAT, { rest_seconds: null })])];
  const page = () => <WorkoutAssignmentDetailScreen />;
  const json = await startFrom(page, 'assignment-start', true);
  expect(JSON.parse(json)[0].restSec).toBe(60); // the timer runs as before
  await phoneKeeps(JSON.stringify([{ ...JSON.parse(json)[0], exerciseName: 'High-bar squat' }]), true);
  server.rows = [now()];
  const view = await wrap(page());
  await pass(1);
  expect(view.getByText('Resume workout')).toBeTruthy();
  expect(view.getByText('High-bar squat')).toBeTruthy();
  expect(view.getByText('4 sets × 5 reps · 185 lb')).toBeTruthy();
  expect(view.queryByText(/\brest\b/)).toBeNull();
});

it('d: a saved list that cannot be read: the page draws the newest and still resumes', async () => {
  server.rows = [was()];
  const json = await startFrom(() => <WorkoutAssignmentDetailScreen />, 'assignment-start', true);
  const saved = (await loadActiveWorkoutSession('client-a'))?.session;
  await saveActiveWorkoutSession('client-a', { ...saved!, exercisesJson: json.slice(0, 20) });
  server.rows = [now()];
  const view = await wrap(<WorkoutAssignmentDetailScreen />);
  await pass(1);
  expect(view.getByText('Resume workout')).toBeTruthy();
  expect(view.getByText('Pull Up')).toBeTruthy();
});

it('d: "Log it for Monday" on a workout under way hands over the exercises it began with, and the missed day', async () => {
  server.rows = [was('mon', '2026-11-23')];
  const json = await startFrom(() => <WorkoutScreen />, 'missed-log', true);
  server.rows = [now('mon', '2026-11-23')];
  const view = await wrap(<WorkoutScreen />);
  await pass(1);
  await fireEvent.press(view.getByTestId('missed-log'));
  expect(opened()).toEqual([expect.objectContaining({ exercises: json, resume: true, assignmentId: 'mon', logDay: '2026-11-23' })]);
});

it('d: a workout finished on another phone while a start of it is still kept here: the newest exercises, and nothing to resume', async () => {
  server.rows = [was()];
  await startFrom(() => <WorkoutAssignmentDetailScreen />, 'assignment-start', true);
  server.rows = [now('wed', WED, { completed_at: `${WED}T11:00:00.000Z` })];
  const view = await wrap(<WorkoutAssignmentDetailScreen />);
  await pass(1);
  expect(view.getByText('Completed')).toBeTruthy();
  expect(view.getByText('Pull Up')).toBeTruthy();
  expect(view.queryByText('Push Up')).toBeNull();
  expect(view.queryByTestId('assignment-start')).toBeNull();
});

describe('e: the "Workout in progress" card, while there is no reason to hide it', () => {
  it.each([
    ['the list was not read', () => { server.silent = true; }, undefined],
    ['a routine or a quick workout', () => undefined, ''],
    ['something was entered', () => undefined, 'wed'],
  ])('%s: it stays', async (why, happens, assignmentId) => {
    await phoneKeeps(JSON.stringify([{ exerciseId: SQUAT, exerciseName: 'Back Squat', sets: 9, reps: 9, restSec: 9 }]), why.startsWith('something'), assignmentId);
    happens();
    const view = await wrap(<WorkoutScreen />);
    await pass(1);
    expect(view.getByTestId('workout-resume-card')).toBeTruthy();
  });
});

it('another client on the same phone never sees the first one\'s started workout, not for a moment', async () => {
  server.rows = [was()];
  await startFrom(() => <WorkoutAssignmentDetailScreen />, 'assignment-start', true);
  const page = () => <QueryClientProvider client={queryClient}><WorkoutAssignmentDetailScreen /></QueryClientProvider>;
  const view = await render(page());
  await pass(1);
  expect(view.getByText('Resume workout')).toBeTruthy();
  mockUser.id = 'client-b';
  try {
    const slowPhone = jest.spyOn(AsyncStorage, 'getItem').mockReturnValue(new Promise(() => undefined));
    await view.rerender(page());
    expect(view.getByText('Start workout')).toBeTruthy();
    slowPhone.mockRestore();
  } finally { mockUser.id = 'client-a'; }
});
