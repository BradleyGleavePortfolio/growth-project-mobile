/**
 * EXERCISE-LIST-M (#ALM-E170): the real screens on the list inside the app, with no connection: Add exercise in the
 * live workout, the client's routine builder, a kept session and a saved routine that hold an old name, and the
 * plan page. Only the edges are stand-ins: the phone's database file, the server and the workout store.
 * One exercise is one exercise whatever name or id it was saved with: a plan with words for ids, two names in one
 * workout, two old names of one row, and a weighted pull up, which has a weight to enter.
 */
import React from 'react';
import { Alert, StyleSheet } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { buildActiveWorkoutExercises } from '../utils/workout/buildActiveWorkout';
import { routineToSessionExercises } from '../utils/workout/workoutLogging';
import type { ClientWorkoutAssignmentWithPlan } from '../api/workoutBuilderApi';

jest.mock('../screens/client/active-workout/line/lineSwitch', () => ({ LINE_PAGES: false })); // the page before "Line by line" (LINE-TESTS-MOVE-M)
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
let mockPlans: unknown[] = [];
jest.mock('../hooks/useWorkoutBuilder', () => ({
  useMyWorkoutAssignments: () => ({ data: mockPlans, isLoading: false, isError: false, refetch: jest.fn(), isRefetching: false }),
}));
jest.mock('../offline', () => ({
  queueWorkout: jest.fn(async () => ({ id: 'queued-list', alreadySynced: false })),
  settleQueuedWorkout: jest.fn(async () => undefined), releaseQueuedWorkout: jest.fn(), triggerSync: jest.fn(async () => undefined),
}));
let mockHistory: unknown[] = [];
const mockOffline = () => Promise.reject(Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }));
let mockGet: (url: string) => Promise<unknown> = mockOffline;
jest.mock('../services/api', () => ({
  __esModule: true,
  // No connection, unless a case says otherwise: every read of the server fails.
  default: { get: (url: string) => mockGet(url) },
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
import ClientWorkoutViewerScreen from '../screens/client/ClientWorkoutViewerScreen';
import RoutineBuilderScreen from '../screens/client/RoutineBuilderScreen';
import { createIdentityPersistence } from '../services/queryClient';
import { draftModel, draftPatch } from '../utils/coach/aiWorkoutDraftDays';

let qc: QueryClient;
beforeEach(() => {
  jest.clearAllMocks();
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  mockLoadSession.mockResolvedValue(null);
  mockCreate.mockResolvedValue({ id: 'saved-list' });
  mockHistory = [];
  mockPlans = [];
  mockGet = mockOffline;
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

describe('Add exercise in the live workout', () => {
  async function picker() {
    mockParams = { routineName: 'Quick Workout', exercises: '[]' };
    const view = await open(<ActiveWorkoutScreen />);
    await press(view, view.getByText('Add exercise'));
    return { view, search: await view.findByPlaceholderText('Search exercises...') };
  }

  it('opens on our own list, most used first, and one letter searches it', async () => {
    const { view, search } = await picker();
    expect(await view.findByText('Bodyweight Squat')).toBeTruthy();
    expect(view.queryByText('Push-Ups')).toBeNull();
    expect(view.getAllByText('Chest \u00b7 body weight').length).toBeGreaterThan(0);
    await fireEvent.changeText(search, 'z');
    expect(view.getByText('Zercher Squat')).toBeTruthy();
    expect(view.queryByText('Bodyweight Squat')).toBeNull();
  });

  it('the chip row keeps its height above the long list', async () => {
    const { view } = await picker();
    let row = view.getByText('Stretching').parent;
    while (row && !row.props.horizontal) row = row.parent;
    // A scroll view shrinks by default, by its share of the content: next to 392 rows this one was 0 or 1 point high.
    expect(StyleSheet.flatten(row?.props.style)).toMatchObject({ flexGrow: 0, flexShrink: 0 });
  });

  it('a chip narrows the rows, alone and with typed words', async () => {
    const { view, search } = await picker();
    expect(await view.findByText('Push Up')).toBeTruthy();
    await press(view, view.getByText('Legs'));
    expect(view.getByText('Bodyweight Squat')).toBeTruthy();
    expect(view.queryByText('Push Up')).toBeNull();
    await fireEvent.changeText(search, 'press');
    expect(view.getByText('Leg Press')).toBeTruthy();
    expect(view.queryByText('Barbell Bench Press')).toBeNull();
  });

  it('"press up" finds Push Up; it reads BW, an added weight shows, and it saves with its name and muscle', async () => {
    const { view, search } = await picker();
    await fireEvent.changeText(search, 'press up');
    await press(view, view.getByText('Push Up'));
    await waitFor(() => expect(view.getAllByText('BW \u00d7 10')).toHaveLength(2));
    await fireEvent.changeText(view.getByTestId('set-weight-0-0'), '20');
    await press(view, view.getByTestId('set-done-0-0'));
    await waitFor(() => expect(view.getByText('20 lb \u00d7 10')).toBeTruthy());
    expect(await finish(view)).toEqual([expect.objectContaining({ exercise_name: 'Push Up', muscle_group: 'chest', weight_per_set: [20] })]);
  });
});

describe('the client\'s routine builder', () => {
  async function picker() {
    mockParams = {};
    const view = await open(<RoutineBuilderScreen />);
    await press(view, view.getByLabelText('Add exercise'));
    await waitFor(() => expect(view.getByText(/results?$/)).toBeTruthy());
    return { view, search: view.getByLabelText('Search exercises') };
  }

  it('opens on the 392 rows, searches from the first letter, and has the stretching chip', async () => {
    const { view, search } = await picker();
    expect(view.getByText('392 results')).toBeTruthy();
    await fireEvent.changeText(search, 'z');
    expect(view.getByText('12 results')).toBeTruthy();
    expect(view.getByLabelText('Add Zercher Squat')).toBeTruthy();
    await fireEvent.changeText(search, '');
    await press(view, view.getByLabelText('Filter stretching'));
    expect(view.getByText('41 results')).toBeTruthy();
    expect(view.getByLabelText('Add Hip Flexor Stretch')).toBeTruthy();
  });

  it('"press up" finds Push Up first, and the routine saves it by its name', async () => {
    const { view, search } = await picker();
    await fireEvent.changeText(search, 'press up');
    expect(view.getAllByLabelText(/^Add .*Push Up$/)[0].props.accessibilityLabel).toBe('Add Push Up');
    await press(view, view.getByLabelText('Add Push Up'));
    await fireEvent.changeText(view.getByLabelText('Routine name'), 'Push day');
    await press(view, view.getByLabelText('Save routine'));
    await waitFor(() => expect(mockCreateRoutine).toHaveBeenCalledTimes(1));
    expect(mockCreateRoutine.mock.calls[0][0].exercises).toEqual([expect.objectContaining({ exercise_name: 'Push Up', muscle_group: 'chest' })]);
  });
});

describe('work that holds an old name', () => {
  // Last time was saved under the list's name.
  const LAST = [{ id: 'last', exercises: [{
    exercise_name: 'Push Up', muscle_group: 'chest', sets_completed: 3, weight_per_set: [0, 0, 0], reps_per_set: [14, 13, 12],
  }] }];
  async function readsAsPushUps(view: View) {
    await waitFor(() => expect(view.getAllByText('BW \u00d7 10')).toHaveLength(2));
    expect(view.getAllByText('Push-Ups').length).toBeGreaterThan(0);
    await waitFor(() => expect(view.getByLabelText('Use previous set 1: body weight, 14 reps')).toBeTruthy());
    await press(view, view.getByTestId('set-done-0-0'));
    expect(await finish(view)).toEqual([expect.objectContaining({ exercise_name: 'Push-Ups', muscle_group: 'chest', sets_completed: 1 })]);
  }

  it('a kept session with Push-Ups opens, reads BW, keeps its previous sets and saves', async () => {
    mockHistory = LAST;
    mockLoadSession.mockResolvedValue({ isStale: false, session: {
      version: 1, startedAtMs: Date.now() - 60000, updatedAtMs: Date.now(), routineName: 'Quick Workout', exercisesJson: '[]',
      idempotencyKey: '0b6f2a3e-4b1c-4d2e-9f00-1a2b3c4d5e6f', workoutNotes: '',
      sessionExercises: [{ exerciseId: 'ex_before', exerciseName: 'Push-Ups', muscleGroup: 'chest', restSec: 60,
        sets: [0, 1, 2].map(() => ({ weight: 0, reps: 10, completed: false })) }],
    } });
    mockParams = { routineName: 'Quick Workout', exercises: '[]', resume: true };
    await readsAsPushUps(await open(<ActiveWorkoutScreen />));
  });

  it('a saved routine with Push-Ups opens, reads BW, keeps its previous sets and saves', async () => {
    mockHistory = LAST;
    const exercises = routineToSessionExercises({ id: 'routine-7', name: 'My push day', exercises: [{
      exercise_name: 'Push-Ups', muscle_group: 'chest', default_sets: 3, default_reps: 10, default_rest_seconds: 60, catalog_exercise_id: null,
    }] });
    mockParams = { routineId: 'routine-7', routineName: 'My push day', exercises: JSON.stringify(exercises) };
    await readsAsPushUps(await open(<ActiveWorkoutScreen />));
  });
});

/** A plan's row and a plan, as GET /assignments/me sends them. */
const planRow = (id: string, order: number, weight = 0) => ({
  exercise_external_id: id, order, sets: 3, reps_or_duration_seconds: 8, unit: 'reps', weight_lbs: weight, rest_seconds: 60, superset_group_id: null, notes: null,
});
const planOf = (exercises: Array<ReturnType<typeof planRow>>) => ({
  id: 'asg-1', workout_plan_id: 'plan-1', client_id: 'client-a', assigned_by_coach_id: 'coach-1', scheduled_for: '2026-12-22T12:00:00',
  completed_at: null, post_rpe: null, post_notes: null, snapshot: { plan_name: 'Upper A', plan_type: 'strength' }, snapshot_source: true, roman_adjusted_sets: [],
  workout_plan: { id: 'plan-1', coach_id: 'coach-1', name: 'Upper A', type: 'strength', duration_estimate_minutes: 30, created_at: '', updated_at: '', archived_at: null, exercises: [] },
  exercises,
} as unknown as ClientWorkoutAssignmentWithPlan);
/** The plan's rows started as a workout. */
const startPlan = (exercises: Array<ReturnType<typeof planRow>>) => {
  mockParams = { routineName: 'Upper A', exercises: JSON.stringify(buildActiveWorkoutExercises({ exercises } as never)) };
  return open(<ActiveWorkoutScreen />);
};
const startRoutine = (names: string[]) => {
  mockParams = { routineId: 'routine-7', routineName: 'My day', exercises: JSON.stringify(routineToSessionExercises({
    id: 'routine-7', name: 'My day', exercises: names.map((exercise_name) => ({
      exercise_name, muscle_group: 'arms', default_sets: 3, default_reps: 10, default_rest_seconds: 60, catalog_exercise_id: null,
    })),
  })) };
  return open(<ActiveWorkoutScreen />);
};
const lastTime = (...lifts: Array<[string, number]>) => [{ id: 'last', exercises: lifts.map(([exercise_name, weight]) => ({
  exercise_name, muscle_group: 'arms', sets_completed: 3, weight_per_set: [weight, weight, weight], reps_per_set: [10, 10, 10],
})) }];

it('the plan page with no answer from the server shows the list\'s names and BW', async () => {
  mockPlans = [planOf([planRow('seed:bw-035', 1), planRow('seed:push-001', 2), planRow('0025', 3)])];
  const view = await open(<ClientWorkoutViewerScreen />);
  await waitFor(() => expect(view.getByText('Chin Up')).toBeTruthy());
  expect(view.getByText('Barbell Bench Press')).toBeTruthy();
  expect(view.getByText('Exercise 3')).toBeTruthy();
  expect(view.getAllByText(/BW prescribed$/)).toHaveLength(1);
  expect(view.getAllByText(/0 lb prescribed$/)).toHaveLength(2);
});

describe('a plan whose rows hold words for ids, as the coach\'s builder writes them', () => {
  const WORDS = [planRow('barbell-back-squat', 1), planRow('push-up', 2)];
  // GET /exercises/<word> answers with a row of our own list.
  const SERVER: Record<string, unknown> = {
    'barbell-back-squat': { id: 'seed:legs-001', name: 'Back Squat', equipment: 'barbell' },
    'push-up': { id: 'seed:push-003', name: 'Push Up', equipment: 'body weight' },
  };
  const namesOf = (view: View) => view.queryAllByText(/^(Back Squat|Push Up|Exercise \d+)$/).map((n) => n.props.children);

  it('keeps its names and its BW when it was seen at home and the app is opened again with no signal', async () => {
    mockPlans = [planOf(WORDS)];
    mockGet = (url) => {
      const answer = SERVER[decodeURIComponent(url.split('/').pop() as string)];
      return answer ? Promise.resolve({ data: answer }) : mockOffline();
    };
    const page = (client: QueryClient) => render(<QueryClientProvider client={client}><ClientWorkoutViewerScreen /></QueryClientProvider>);
    const home = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const kept = createIdentityPersistence('member-words', { client: home });
    await kept.restore();
    const atHome = await page(home);
    await waitFor(() => expect(atHome.getByText('Push Up')).toBeTruthy());
    await act(async () => { await new Promise((r) => setTimeout(r, 1500)); }); // the cache is written at most once a second
    await kept.drain({ timeoutMs: 2000 });
    await atHome.unmount();
    kept.retire();
    home.clear();

    mockGet = mockOffline;
    const gym = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const again = createIdentityPersistence('member-words', { client: gym });
    await again.restore();
    const atGym = await page(gym);
    await act(async () => { await new Promise((r) => setTimeout(r, 100)); });
    const seen = { names: namesOf(atGym), bw: atGym.queryAllByText(/BW prescribed$/).length };
    await atGym.unmount();
    again.retire();
    gym.clear();
    expect(seen).toEqual({ names: ['Back Squat', 'Push Up'], bw: 1 });
  }, 20000);

  it('has them on the first open with no signal too', async () => {
    mockPlans = [planOf(WORDS)];
    const view = await open(<ClientWorkoutViewerScreen />);
    expect(namesOf(view)).toEqual(['Back Squat', 'Push Up']);
    expect(view.getAllByText(/BW prescribed$/)).toHaveLength(1);
  });

  it('starts as a workout with no signal: Push Up reads BW and saves under its name', async () => {
    const view = await startPlan([WORDS[1]]);
    await waitFor(() => expect(view.getAllByText('BW \u00d7 8')).toHaveLength(2));
    await press(view, view.getByTestId('set-done-0-0'));
    expect(await finish(view)).toEqual([expect.objectContaining({ exercise_name: 'Push Up', weight_per_set: [0] })]);
  });
});

describe('a coach types an exercise with an apostrophe into a plan draft', () => {
  // The box on the draft, what approve saves, the client's plan page, and the workout.
  it.each([
    ["Farmer's Walk", 'Farmers Walk'], ['Farmer\u2019s Walk', 'Farmers Walk'], ["Child's Pose", "Child's Pose"], ['Child\u2018s Pose', "Child's Pose"],
    ["World's Greatest Stretch", "World's Greatest Stretch"], ['World\u2019s Greatest Stretch', "World's Greatest Stretch"],
  ])('%s: the client reads %s, with no answer from the server', async (typed, name) => {
    const stored = { summary: 'Block', days: [{ week: 1, day: 1, name: 'A', type: 'strength', exercises: [{ ...planRow('plank', 1), name: 'Plank' }] }] };
    const { view: draft, days } = draftModel(stored);
    draft.weeks[0].days[0].exercises[0].name = typed;
    const sent = draftPatch(draft, days ?? [], stored).days[0].exercises as Array<ReturnType<typeof planRow>>;
    mockPlans = [planOf(sent)];
    const page = await open(<ClientWorkoutViewerScreen />);
    expect(page.getByText(name)).toBeTruthy();
    await page.unmount();
    expect(buildActiveWorkoutExercises({ exercises: sent } as never)[0].exerciseName).toBe(name);
  });
});

describe('two names of one row', () => {
  it('Back Squat offers the newest set of the exercise, 225 saved as Barbell Squat, not the 135 of months ago', async () => {
    mockHistory = [...lastTime(['Barbell Squat', 225]), ...lastTime(['Back Squat', 135])];
    const view = await startRoutine(['Back Squat']);
    await waitFor(() => expect(view.getByLabelText('Use previous set 1: 225 pounds, 10 reps')).toBeTruthy());
  });

  it('two old names keep their own last weight: Rope Pushdown shows and saves 35, not the 60 of Tricep Pushdown', async () => {
    mockHistory = lastTime(['Tricep Pushdown', 60], ['Rope Pushdown', 35]);
    const view = await startRoutine(['Rope Pushdown', 'Tricep Pushdown']);
    await waitFor(() => expect(view.getByLabelText('Use previous set 1: 35 pounds, 10 reps')).toBeTruthy());
    await press(view, view.getByTestId('set-done-0-0'));
    expect(await finish(view)).toEqual([expect.objectContaining({ exercise_name: 'Rope Pushdown', weight_per_set: [35] })]);
  });

  it('an old and a new name in one workout are one exercise: one star, and one line in the session summary', async () => {
    mockHistory = lastTime(['Barbell Squat', 200]);
    const view = await startRoutine(['Barbell Squat', 'Back Squat']);
    await waitFor(() => expect(view.getByLabelText('Use previous set 1: 200 pounds, 10 reps')).toBeTruthy());
    await fireEvent.changeText(view.getByTestId('set-weight-0-0'), '205');
    await press(view, view.getByTestId('set-done-0-0'));
    expect(view.getAllByText('1 \u00d7 10 at 205 lb, heaviest in your last 50 saved workouts')).toHaveLength(1);
    await press(view, view.getByTestId('exercise-waiting-1'));
    await press(view, view.getByTestId('set-value-1-0'));
    await fireEvent.changeText(view.getByTestId('set-weight-1-0'), '215');
    await press(view, view.getByTestId('set-done-1-0'));
    expect(view.getAllByText(/heaviest in your last 50 saved workouts$/).map((n) => n.props.children))
      .toEqual(['1 \u00d7 10 at 215 lb, heaviest in your last 50 saved workouts']);
    expect(view.getAllByText(/is the heaviest in the last 50 saved workouts\.$/).map((n) => n.props.children))
      .toEqual(['Back Squat at 215 lb is the heaviest in the last 50 saved workouts.']);
  });
});

describe('an exercise whose name starts with Weighted has a weight to enter', () => {
  /** A pound box and no BW anywhere on the page. */
  async function asksForPounds(view: View) {
    await waitFor(() => expect(view.getByLabelText('Set 1 weight in pounds')).toBeTruthy());
    expect(view.queryAllByText(/BW/)).toHaveLength(0);
  }

  it.each(['Weighted Pull Up', 'Weighted Dip', 'Weighted Push Up'])('%s, picked by the client', async (name) => {
    mockParams = { routineName: 'Quick Workout', exercises: '[]' };
    const view = await open(<ActiveWorkoutScreen />);
    await press(view, view.getByText('Add exercise'));
    await fireEvent.changeText(await view.findByPlaceholderText('Search exercises...'), name);
    await press(view, view.getByText(name));
    await asksForPounds(view);
  });

  it.each(['seed:bw-038', 'weighted-pull-up'])('in a coach\'s plan, as %s: 0 lb and 45 lb prescribed, and a pound box', async (id) => {
    mockPlans = [planOf([planRow(id, 1), planRow(id, 2, 45)])];
    const page = await open(<ClientWorkoutViewerScreen />);
    expect(page.getAllByText('Weighted Pull Up')).toHaveLength(2);
    expect(page.getAllByText(/ 0 lb prescribed$/)).toHaveLength(1);
    expect(page.getAllByText(/ 45 lb prescribed$/)).toHaveLength(1);
    await page.unmount();
    await asksForPounds(await startPlan([planRow(id, 1)]));
  });

  it('in an old saved routine, as WEIGHTED pull-ups, with the star for a new best', async () => {
    mockHistory = lastTime(['Weighted Pull Up', 45]);
    const view = await startRoutine(['WEIGHTED pull-ups']);
    await asksForPounds(view);
    await waitFor(() => expect(view.getByLabelText('Use previous set 1: 45 pounds, 10 reps')).toBeTruthy());
    await fireEvent.changeText(view.getByTestId('set-weight-0-0'), '60');
    await press(view, view.getByTestId('set-done-0-0'));
    await waitFor(() => expect(view.getByText('1 \u00d7 10 at 60 lb, heaviest in your last 50 saved workouts')).toBeTruthy());
  });
});
