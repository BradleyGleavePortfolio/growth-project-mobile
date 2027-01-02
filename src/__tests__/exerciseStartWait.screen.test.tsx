/**
 * EXERCISE-LIST-M: how long Start waits for the names of a plan when the phone has bars and no answer comes. An exercise
 * the app can name itself is never waited for. For any other id the wait ends two seconds after the page first asked, and
 * the workout starts with the words of the id, as it does when the lookup has failed. The three doors to a coach's
 * workout: Train, the workout page, and "Log it for" on the missed day card.
 */
import React from 'react';
import { Text } from 'react-native';
import { act, cleanup, fireEvent, render, renderHook } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockGet = jest.fn();
jest.mock('../screens/client/active-workout/line/lineSwitch', () => ({ LINE_PAGES: false })); // the page before "Line by line" (LINE-TESTS-MOVE-M)
jest.mock('../services/api', () => ({ __esModule: true, default: { get: (url: string) => mockGet(url) } }));
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, getParent: () => undefined, addListener: () => () => undefined }),
  useRoute: () => ({ params: { assignmentId: 'asg-1' } }),
  useFocusEffect: () => undefined,
}));
let mockAssignment: unknown;
jest.mock('../hooks/useWorkoutBuilder', () => ({
  useMyWorkoutAssignment: () => ({ data: mockAssignment, isLoading: false, isError: false, refetch: jest.fn(), isRefetching: false }),
}));
jest.mock('../hooks/usePhysicianOk', () => ({ usePhysicianOk: () => ({ known: true, waits: false, haveIt: jest.fn(), ask: jest.fn(async () => undefined) }) }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client-a', role: 'student', coach_id: 'coach-1' }) }));
jest.mock('../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [{ coach_id: 'coach-1', name: 'Sam Rivera' }] }) }));
jest.mock('../storage/activeWorkoutSession', () => ({ loadActiveWorkoutSession: async () => null }));
jest.mock('../components/workout/RefusedWorkoutCard', () => () => null);
jest.mock('../ui/haptics/haptics.service', () => ({ HapticService: { mediumImpact: jest.fn(), softImpact: jest.fn(), selection: jest.fn(), success: jest.fn() } }));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, useFonts: () => [true] }));

import { useExerciseNames } from '../hooks/useExerciseNames';
import WorkoutAssignmentDetailScreen from '../screens/client/WorkoutAssignmentDetailScreen';
import { TrainDay, TrainHead, type TrainWorkout } from '../screens/client/train/TrainToday';

const WED = '2026-11-25';
const planOf = (ids: string[], day = WED, id = 'asg-1') => ({
  id, workout_plan_id: 'plan-1', client_id: 'client-a', assigned_by_coach_id: 'coach-1', scheduled_for: `${day}T00:00:00.000Z`,
  completed_at: null, skipped_at: null, post_rpe: null, post_notes: null, snapshot: { plan_name: 'Upper A', plan_type: 'strength' }, snapshot_source: true, roman_adjusted_sets: [],
  workout_plan: { id: 'plan-1', coach_id: 'coach-1', name: 'Upper A', type: 'strength', duration_estimate_minutes: 30, created_at: '', updated_at: '', archived_at: null, exercises: [] },
  exercises: ids.map((exercise_external_id, i) => ({
    exercise_external_id, order: i + 1, sets: 3, reps_or_duration_seconds: 8, unit: 'reps', weight_lbs: 135, rest_seconds: 60, superset_group_id: null, notes: null,
  })),
} as unknown as TrainWorkout);

let qc: QueryClient;
const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
const pass = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
type Params = { exercises: string };
const mockStart = jest.fn((_p: Params) => undefined);

/** Each door: the page with this plan, its button, and the params every start so far was given. */
const DOORS: Array<[string, (ids: string[]) => React.ReactElement, string, () => Params[]]> = [
  ['Train', (ids) => <TrainDay workout={planOf(ids)} hasAny state="ready" coachless={false} coachId="coach-1" userId="client-a" onStart={mockStart as never} onRetry={jest.fn()} today={WED} />,
    'train-start', () => mockStart.mock.calls.map(([p]) => p)],
  ['the workout page', (ids) => { mockAssignment = planOf(ids); return <WorkoutAssignmentDetailScreen />; },
    'assignment-start', () => mockNavigate.mock.calls.map(([, p]) => p)],
  ['"Log it for" on the missed day card', (ids) => <TrainHead on rows={[planOf(ids, '2026-11-23')]} today={WED} state="ready"><Text>Workouts</Text></TrainHead>,
    'missed-log', () => mockNavigate.mock.calls.map(([, p]) => p)],
];
const namesOf = (starts: Params[]) => starts.map((p) => JSON.parse(p.exercises).map((e: { exerciseName: string }) => e.exerciseName));

beforeEach(() => {
  jest.useFakeTimers();
  mockNavigate.mockReset();
  mockStart.mockClear();
  // Bars on the phone, and no answer.
  mockGet.mockReset().mockImplementation(() => new Promise(() => undefined));
  qc = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
});
afterEach(async () => {
  await cleanup();
  qc.clear();
  jest.useRealTimers();
});

describe.each(DOORS)('%s, while no answer comes', (_door, page, button, starts) => {
  it.each([
    ['words', ['barbell-back-squat', 'push-up']], ['our own ids', ['seed:legs-001', 'seed:push-003']],
  ])('a plan of %s the app can name starts at once', async (_what, ids) => {
    const view = await render(page(ids), { wrapper });
    await pass(1);
    expect(mockGet).toHaveBeenCalledTimes(2);
    await fireEvent.press(view.getByTestId(button));
    expect(namesOf(starts())).toEqual([['Back Squat', 'Push Up']]);
  });

  it('one word the app cannot name: Start waits two seconds, no more, and goes on with the words of the id', async () => {
    const view = await render(page(['push-up', 'dumbbell-bicep-curl']), { wrapper });
    await pass(1900);
    await fireEvent.press(view.getByTestId(button));
    expect(starts()).toEqual([]);
    await pass(100);
    await fireEvent.press(view.getByTestId(button));
    expect(namesOf(starts())).toEqual([['Push Up', 'Dumbbell Bicep Curl']]);
  });

  it('a name that comes within the two seconds goes into the workout; one that comes after Start changes nothing in it', async () => {
    let answer: (name: string) => void = () => undefined;
    mockGet.mockImplementation(() => new Promise((resolve) => { answer = (name) => resolve({ data: { id: '0025', name, equipment: 'barbell' } }); }));
    const early = await render(page(['0025']), { wrapper });
    await pass(500);
    await act(async () => { answer('barbell row'); await jest.advanceTimersByTimeAsync(1); });
    await fireEvent.press(early.getByTestId(button));
    expect(namesOf(starts())).toEqual([['Barbell Row']]);
    await early.unmount();
    qc.clear();

    const late = await render(page(['0025']), { wrapper });
    await pass(2000);
    await fireEvent.press(late.getByTestId(button));
    await act(async () => { answer('barbell row'); await jest.advanceTimersByTimeAsync(1); });
    expect(namesOf(starts())).toEqual([['Barbell Row'], ['Exercise']]);
  });
});

describe('the wait itself', () => {
  const hook = (ids: string[]) => renderHook(({ list }: { list: string[] }) => useExerciseNames(list), { wrapper, initialProps: { list: ids } });

  it('is counted from the first ask: the same plan read again does not start it again, another plan has its own', async () => {
    const view = await hook(['no-such-lift']);
    await pass(1500);
    await view.rerender({ list: ['no-such-lift'] });
    expect(view.result.current.loading).toBe(true);
    await pass(500);
    expect(view.result.current.loading).toBe(false);
    await view.rerender({ list: ['no-other-lift'] });
    expect(view.result.current.loading).toBe(true);
    await pass(2000);
    expect(view.result.current.loading).toBe(false);
  });

  it('is counted from the first ask when the first try fails and the second gets no answer', async () => {
    mockGet.mockImplementationOnce(() => Promise.reject(new Error('Network Error')));
    const view = await hook(['no-such-lift']);
    await pass(1999);
    expect(mockGet).toHaveBeenCalledTimes(2);
    expect(view.result.current.loading).toBe(true);
    await pass(1);
    expect(view.result.current.loading).toBe(false);
  });

  it('leaves no timer behind when the page is left, and starts none when the app has every name', async () => {
    const started = jest.spyOn(global, 'setTimeout');
    const stopped = jest.spyOn(global, 'clearTimeout');
    /** The two second timers started so far. */
    const waits = () => started.mock.calls.flatMap(([, ms], i) => (ms === 2000 ? [started.mock.results[i].value] : []));
    const known = await hook(['push-up', 'seed:push-001', 'ex_made_here']);
    await known.unmount();
    expect(waits()).toHaveLength(0);
    const view = await hook(['no-such-lift']);
    expect(waits()).toHaveLength(1);
    expect(stopped).not.toHaveBeenCalledWith(waits()[0]);
    await view.unmount();
    expect(stopped).toHaveBeenCalledWith(waits()[0]);
    started.mockRestore();
    stopped.mockRestore();
  });
});
