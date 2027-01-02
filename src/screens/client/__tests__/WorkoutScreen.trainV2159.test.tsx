/**
 * C1-TRAIN-TAB (agent 159): the Style C v2 top of the Train tab behind featureFlags.clientTrainV2.
 *   - The week masthead (ring and day strip), the coach's first note on sage, today's workout with Start
 *     workout under its name (#TRAIN-START-TOP) as the one forest action, and lettered blocks.
 *   - Start opens the live workout with the assignment (no dead button); it waits for the exercise names.
 *   - Coachless: "Your plan", no coach voice, the own workout stays; loading and failed states are true.
 *   - A note is signed only by the coach who set the workout (fix round 1, B1); Roman-adjusted rows keep the
 *     Detail screen's "Updated by your coach" mark.
 *   - The flag is off by default, and off the tab is today's (WorkoutScreen.calm130 and coachless135).
 */
import React from 'react';
import { AppState, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { lightTokens } from '../../../theme/tokens';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { addDays, getTodayString } from '../../../utils/date';
import { blocksOf, featuredWorkout, trainWeek } from '../train/TrainToday';

jest.mock('../../../config/featureFlags', () => ({ featureFlags: { clientTrainV2: true, romanChat: false, clientTutorial: false } }));

let mockUser: { id: string; email: string; role: string; coach_id?: string } = { id: 'c1', email: 'c1@example.test', role: 'client' };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/usePhysicianOk', () => ({ usePhysicianOk: () => ({ known: true, waits: false, haveIt: jest.fn(), ask: jest.fn(async () => undefined) }) }));
jest.mock('../../../lib/userCache', () => ({ ...jest.requireActual('../../../lib/userCache'), readUserCacheSync: () => null }));

const mockNavigate = jest.fn();
const mockNavigation = { navigate: mockNavigate, setParams: jest.fn(), getParent: () => ({ navigate: mockNavigate }) };
jest.mock('@react-navigation/native', () => {
  const ReactLib = jest.requireActual('react');
  return {
    NavigationContext: require('react').createContext(undefined),
    useNavigation: () => mockNavigation,
    useRoute: () => ({ params: {} }),
    useFocusEffect: (cb: () => undefined | (() => void)) => {
      ReactLib.useEffect(() => {
        const cleanup = cb();
        return typeof cleanup === 'function' ? cleanup : undefined;
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);
    },
  };
});
const mockGetRoutines = jest.fn(async () => ({ data: [] as unknown[] }));
jest.mock('../../../services/api', () => ({
  workoutApi: {
    getRoutines: () => mockGetRoutines(),
    getAll: async () => ({ data: [] }),
    getVolume: async () => ({ data: [] }),
    deleteWorkout: jest.fn(async () => ({})),
  },
}));
const mockRefetch = jest.fn(async () => ({}));
let mockQuery: { data?: unknown[]; isLoading?: boolean; isError?: boolean } = {};
jest.mock('../../../hooks/useWorkoutBuilder', () => ({ useMyWorkoutAssignments: () => ({ ...mockQuery, refetch: mockRefetch }), handListedAssignment: jest.fn() }));
jest.mock('../../../hooks/useCalendar', () => ({ useMyCoaches: (on: boolean) => ({ data: on ? [{ coach_id: 'coach', name: 'Sam Rivera' }] : undefined }) }));
let mockNames: { names: Record<string, string>; loading: boolean } = { names: {}, loading: false };
jest.mock('../../../hooks/useExerciseNames', () => ({ useExerciseNames: () => mockNames }));
const mockLoadSession = jest.fn();
jest.mock('../../../storage/activeWorkoutSession', () => ({ loadActiveWorkoutSession: (...a: unknown[]) => mockLoadSession(...a) }));
jest.mock('../../../components/workout/WorkoutSyncCards', () => () => null);
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, useFonts: () => [true] }));
jest.mock('../../../components/tutorial/PlanExplanationCard', () => () => null);
jest.mock('../../../components/FadeInView', () => ({ children }: { children: React.ReactNode }) => children);

import WorkoutScreen from '../WorkoutScreen';

const today = getTodayString();
const at = (day: string) => `${day}T12:00:00`;
const row = (order: number, id: string, extra: Record<string, unknown> = {}) => ({
  exercise_external_id: id, order, sets: 4, reps_or_duration_seconds: 5, weight_lbs: 185, rest_seconds: 90, superset_group_id: null, notes: null, ...extra,
});
const fullBody = {
  id: 'a1', workout_plan_id: 'p1', client_id: 'c1', assigned_by_coach_id: 'coach', scheduled_for: at(today), completed_at: null,
  post_rpe: null, post_notes: null, snapshot_source: true, snapshot: { plan_name: 'Full body A', plan_type: 'strength' },
  workout_plan: { id: 'p1', name: 'Full body A', type: 'strength', duration_estimate_minutes: 55, exercises: [] },
  exercises: [
    row(1, 'squat', { notes: 'Squats hold at 185 this week.' }),
    row(2, 'pullup', { sets: 3, reps_or_duration_seconds: 8, weight_lbs: null, superset_group_id: 'g1', notes: 'Slow on the way down.' }),
    row(3, 'pushup', { sets: 3, reps_or_duration_seconds: 12, weight_lbs: null, superset_group_id: 'g1' }),
  ],
};
// Done earlier today, so the week holds both on any weekday.
const doneEarlier = { ...fullBody, id: 'a0', completed_at: at(today), snapshot: { plan_name: 'Mobility', plan_type: 'strength' } };
const dateNum = (day: string) => Number(day.slice(8));

function forestButtons(view: { toJSON: () => unknown }): string[] {
  const found: string[] = [];
  const step = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(step); return; }
    const n = node as { props?: Record<string, unknown>; children?: unknown[] };
    const style = StyleSheet.flatten(n.props?.style as StyleProp<ViewStyle>);
    if (n.props?.accessibilityRole === 'button' && style?.backgroundColor === lightTokens.accent) found.push(String(n.props.accessibilityLabel));
    (n.children ?? []).forEach(step);
  };
  step(view.toJSON());
  return found;
}

/** testIDs and text in screen order (top to bottom), to check the ctx#88 section 8.A placement. */
function screenOrder(view: { toJSON: () => unknown }): string[] {
  const seen: string[] = [];
  const step = (node: unknown): void => {
    if (typeof node === 'string') { seen.push(node); return; }
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(step); return; }
    const n = node as { props?: Record<string, unknown>; children?: unknown[] };
    const id = n.props?.testID;
    if (typeof id === 'string') seen.push(id);
    (n.children ?? []).forEach(step);
  };
  step(view.toJSON());
  return seen;
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }));
  jest.spyOn(HapticService, 'mediumImpact').mockResolvedValue(undefined);
  mockUser = { id: 'c1', email: 'c1@example.test', role: 'client', coach_id: 'coach' };
  mockQuery = { data: [doneEarlier, fullBody] };
  mockNames = { names: { squat: 'Back squat', pullup: 'Pull-up', pushup: 'Push-up' }, loading: false };
  mockLoadSession.mockResolvedValue(null);
});

describe('C1 Train tab, Style C v2 (clientTrainV2)', () => {
  it('is off by default in every build', () => {
    // Pins EXPO_PUBLIC_FF_CLIENT_TRAIN_V2 off: this test checks the shipped default.
    const saved = process.env.EXPO_PUBLIC_FF_CLIENT_TRAIN_V2;
    delete process.env.EXPO_PUBLIC_FF_CLIENT_TRAIN_V2;
    try {
      jest.isolateModules(() => expect(jest.requireActual('../../../config/featureFlags').featureFlags.clientTrainV2).toBe(false));
    } finally {
      if (saved !== undefined) process.env.EXPO_PUBLIC_FF_CLIENT_TRAIN_V2 = saved;
    }
  });

  it('draws the week, the coach note and today, with Start workout under the name as the one forest action', async () => {
    const view = await render(<WorkoutScreen />);
    await waitFor(() => expect(view.getByText('Full body A')).toBeTruthy());
    const week = within(view.getByTestId('train-week'));
    expect(week.getByText('This week')).toBeTruthy();
    expect(week.getByText('1 of 2 done')).toBeTruthy();
    expect(view.getByLabelText('1 of 2 done')).toBeTruthy();
    expect(view.getByLabelText(`${dateNum(today)}, Today`)).toBeTruthy();
    expect(view.getByText('Squats hold at 185 this week.')).toBeTruthy();
    expect(view.getByText('Sam')).toBeTruthy();
    expect(view.getByText('3 exercises · about 55 min')).toBeTruthy();
    expect(view.getByText('Back squat')).toBeTruthy();
    expect(view.getByText('4 × 5 · 185 lb')).toBeTruthy();
    expect(view.getByText('Pull-up + Push-up')).toBeTruthy();
    expect(view.getByText('Superset · 3 rounds')).toBeTruthy();
    expect(view.getByTestId('train-block-B')).toBeTruthy();
    expect(view.queryByText('From your coach')).toBeNull();
    expect(forestButtons(view)).toEqual(['Start workout']);
    // the own workout and the coach list stay one tap away.
    await fireEvent.press(view.getByLabelText('Start your own workout'));
    expect(mockNavigate).toHaveBeenLastCalledWith('OwnWorkout', expect.objectContaining({ live: true }));
    await fireEvent.press(view.getByLabelText('Workout plans'));
    expect(mockNavigate).toHaveBeenLastCalledWith('ClientWorkoutViewer');
    expect(view.getByText('1 completed')).toBeTruthy();
  });

  it.each([
    ['Start workout', null],
    ['Resume workout', { session: { assignmentId: 'a1' } }],
  ])('puts the name and %s above the coach note, the details and the blocks (ctx#88 8.A)', async (label, saved) => {
    mockLoadSession.mockResolvedValue(saved);
    const view = await render(<WorkoutScreen />);
    await waitFor(() => expect(view.getByText(label)).toBeTruthy());
    const seen = screenOrder(view);
    const at = ['Second workout today', 'Full body A', 'train-start', 'train-coach-note', 'train-details', 'train-block-A'].map((m) => seen.indexOf(m));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it('with two open and none done, Workout plans reads the open count, never "0 completed"', async () => {
    mockQuery = { data: [fullBody, { ...fullBody, id: 'a2', scheduled_for: at(addDays(today, 2)) }] };
    const view = await render(<WorkoutScreen />);
    await waitFor(() => expect(view.getByText('2 workouts waiting')).toBeTruthy());
    expect(view.queryByText('0 completed')).toBeNull();
  });

  it('Start workout opens the page before the workout of the day, with a medium haptic', async () => {
    const view = await render(<WorkoutScreen />);
    await waitFor(() => expect(view.getByText('Start workout')).toBeTruthy());
    await fireEvent.press(view.getByTestId('train-start'));
    expect(HapticService.mediumImpact).toHaveBeenCalledTimes(1);
    // Its exercises, their names and what the logger is handed: lineStart.screen.test.tsx and lineWalk.nav.test.tsx.
    expect(mockNavigate.mock.calls.at(-1)).toEqual(['WorkoutAssignmentDetail', { assignmentId: 'a1' }]);
  });

  it('waits for the exercise names, and reads Resume workout when this workout is in progress', async () => {
    mockNames = { names: {}, loading: true };
    const waiting = await render(<WorkoutScreen />);
    await waitFor(() => expect(waiting.getByLabelText('Loading exercise names')).toBeTruthy());
    await fireEvent.press(waiting.getByTestId('train-start'));
    expect(mockNavigate).not.toHaveBeenCalledWith('ActiveWorkout', expect.objectContaining({ assignmentId: 'a1' }));
    await waiting.unmount();
    mockNames = { names: {}, loading: false };
    mockLoadSession.mockResolvedValue({ session: { assignmentId: 'a1' } });
    const view = await render(<WorkoutScreen />);
    await waitFor(() => expect(view.getByText('Resume workout')).toBeTruthy());
    expect(mockLoadSession).toHaveBeenCalledWith('c1');
  });

  // LINE-ON-M: a list that cannot be read is no untouched workout, and Train still opens.
  it.each([
    ['without its list', {}],
    ['with null for its list', { sessionExercises: null }],
    ['with another kind for its list', { sessionExercises: { 0: { exerciseName: 'Goblet Squat' } } }],
    ['with null in its list', { sessionExercises: [null] }],
  ])('reads Resume workout for one saved %s', async (_case, broken) => {
    mockLoadSession.mockResolvedValue({ session: { assignmentId: 'a1', exercisesJson: '[]', ...broken } });
    const view = await render(<WorkoutScreen />);
    await waitFor(() => expect(view.getByText('Resume workout')).toBeTruthy());
  });

  it.each([
    ['the coach who set it', 'coach', true, 'Sam'],
    ['a former coach (the workout kept after a move)', 'old-coach', true, null],
    ['a coachless client', 'coach', false, null],
  ])('signs the coach note only with the coach who set the workout: %s', async (_case, author, coached, shown) => {
    mockUser = coached ? { id: 'c1', email: 'c1@example.test', role: 'client', coach_id: 'coach' } : { id: 'c1', email: 'c1@example.test', role: 'client' };
    mockQuery = { data: [{ ...fullBody, assigned_by_coach_id: author }] };
    const view = await render(<WorkoutScreen />);
    await waitFor(() => expect(view.getByText('Full body A')).toBeTruthy());
    if (!coached) {
      expect(view.queryByTestId('train-coach-note')).toBeNull();
    } else {
      expect(view.getByText('Squats hold at 185 this week.')).toBeTruthy();
      if (shown) expect(view.getByTestId('train-coach-note-author').props.children).toBe(shown);
      else expect(view.queryByTestId('train-coach-note-author')).toBeNull();
    }
    if (shown) expect(view.getByText(shown)).toBeTruthy();
    else expect(view.queryByText('Sam')).toBeNull();
  });

  it('keeps the Detail screen mark on a row the coach approved a Roman change for', async () => {
    mockQuery = { data: [{ ...fullBody, roman_adjusted_sets: [{ order: 1, sets: 3 }] }] };
    const view = await render(<WorkoutScreen />);
    await waitFor(() => expect(view.getByText('Updated by your coach')).toBeTruthy());
    expect(view.getByTestId('train-block-A-adjusted')).toBeTruthy();
    expect(view.getByText('3 × 5 · 185 lb')).toBeTruthy();
    expect(view.queryByTestId('train-block-B-adjusted')).toBeNull();
  });

  it('first day with a coach: Nothing planned yet, the coach line, the own workout leads', async () => {
    mockQuery = { data: [] };
    const view = await render(<WorkoutScreen />);
    await waitFor(() => expect(view.getByText('Nothing planned yet.')).toBeTruthy());
    expect(view.getByText('When Sam sends a plan, each day shows here with what to lift and why.')).toBeTruthy();
    // STORE-ROWS-M (#203-E221): no coach can write guidelines, so the green head has the Exercise library alone.
    expect(view.queryByLabelText('Coach guidelines')).toBeNull();
    expect(view.getByLabelText('Exercise library')).toBeTruthy();
    expect(view.queryByTestId('train-week-ring')).toBeNull();
    expect(view.getByLabelText(`${dateNum(today)}, Today`)).toBeTruthy();
    expect(forestButtons(view)).toEqual(['Start your own workout']);
  });

  it('coachless: Your plan, no coach voice, every logging route kept', async () => {
    mockUser = { id: 'c1', email: 'c1@example.test', role: 'client' };
    mockQuery = { data: [] };
    const empty = await render(<WorkoutScreen />);
    await waitFor(() => expect(empty.getByText('Your plan')).toBeTruthy());
    expect(empty.getByText('Nothing planned yet.')).toBeTruthy();
    expect(empty.queryByText(/sends a plan/)).toBeNull();
    expect(empty.queryByLabelText('Coach guidelines')).toBeNull();
    await fireEvent.press(empty.getByLabelText('Start your own workout'));
    expect(mockNavigate).toHaveBeenLastCalledWith('OwnWorkout', expect.objectContaining({ live: true }));
    await empty.unmount();
    mockQuery = { data: [fullBody] };
    const view = await render(<WorkoutScreen />);
    await waitFor(() => expect(view.getByText('Full body A')).toBeTruthy());
    expect(view.queryByTestId('train-coach-note')).toBeNull();
    expect(view.queryByText('Squats hold at 185 this week.')).toBeNull();
    expect(forestButtons(view)).toEqual(['Start workout']);
  });

  it('after a failed routines load with a workout shown, Try again is quiet so Start workout stays the one forest action', async () => {
    mockGetRoutines.mockRejectedValueOnce(new Error('offline'));
    const view = await render(<WorkoutScreen />);
    await waitFor(() => expect(view.getByText('Your routines and history did not load. Check the connection, then try again.')).toBeTruthy());
    expect(view.getByText('Full body A')).toBeTruthy();
    expect(forestButtons(view)).toEqual(['Start workout']);
    await fireEvent.press(view.getByTestId('workout-load-error-retry'));
    await waitFor(() => expect(mockGetRoutines).toHaveBeenCalledTimes(2));
  });

  // NO-SIGNAL-WORKOUT: one line for the whole page, and its Try again reads everything.
  it('with nothing read at all it says so once, and Try again reads both', async () => {
    mockGetRoutines.mockRejectedValueOnce(new Error('offline'));
    mockQuery = { isError: true };
    const view = await render(<WorkoutScreen />);
    await waitFor(() => expect(view.getByText('Could not load your workouts.')).toBeTruthy());
    expect(view.getAllByText('Try again')).toHaveLength(1);
    expect(view.queryByText(/did not load/)).toBeNull();
    for (const t of ['My routines', 'No routines yet', 'Recent workouts', 'No recent workouts']) expect(view.queryByText(t)).toBeNull();
    expect(view.getByLabelText('Start your own workout')).toBeTruthy();
    mockRefetch.mockClear();
    await fireEvent.press(view.getByTestId('train-retry'));
    await waitFor(() => expect(mockGetRoutines).toHaveBeenCalledTimes(2));
    expect(mockRefetch).toHaveBeenCalled();
    await waitFor(() => expect(view.getByText('My routines')).toBeTruthy());
  });

  it('a weak signal: the workout on the phone is there and starts while the routines and the history have no answer yet', async () => {
    mockGetRoutines.mockImplementationOnce(() => new Promise(() => undefined));
    const view = await render(<WorkoutScreen />);
    await waitFor(() => expect(view.getByText('Full body A')).toBeTruthy());
    // Nobody knows yet whether there are any.
    for (const t of ['My routines', 'No routines yet', 'Recent workouts', 'No recent workouts']) expect(view.queryByText(t)).toBeNull();
    await fireEvent.press(view.getByTestId('train-start'));
    expect(mockNavigate).toHaveBeenLastCalledWith('WorkoutAssignmentDetail', { assignmentId: 'a1' });
  });

  it('loading and failed reads are true: a calm skeleton without a Start, then Try again', async () => {
    mockQuery = { isLoading: true };
    const loading = await render(<WorkoutScreen />);
    await waitFor(() => expect(loading.getAllByLabelText("Loading today's workout").length).toBe(2));
    expect(loading.getByText('Workouts')).toBeTruthy();
    // TRAIN-DONE: nobody knows yet whether there is one to start, so no button says so.
    expect(loading.queryByText('Start workout')).toBeNull();
    expect(loading.queryByTestId('train-start')).toBeNull();
    await loading.unmount();
    mockQuery = { isError: true };
    const failed = await render(<WorkoutScreen />);
    await waitFor(() => expect(failed.getByText('This workout did not load.')).toBeTruthy());
    expect(failed.queryByTestId('train-week')).toBeNull();
    await fireEvent.press(failed.getByTestId('train-retry'));
    expect(mockRefetch).toHaveBeenCalled();
    await waitFor(() => expect(failed.getByTestId('train-retry').props.accessibilityState).toMatchObject({ disabled: false }));
  });
});

describe('C1 Train tab helpers', () => {
  const open = (id: string, day: string) => ({ id, scheduled_for: at(day), completed_at: null });
  it('features today; nothing while a later one is to come (TRAIN-DONE); else the latest missed one', () => {
    const later = open('later', addDays(today, 2));
    const missed = open('missed', addDays(today, -2));
    expect(featuredWorkout([later, open('now', today), missed], today)?.id).toBe('now');
    expect(featuredWorkout([missed, later], today)).toBeNull();
    expect(featuredWorkout([open('old', addDays(today, -3)), missed], today)?.id).toBe('missed');
    expect(featuredWorkout([{ ...later, completed_at: at(today) }], today)).toBeNull();
  });

  it('letters blocks in order and keeps a superset on one letter', () => {
    const rows = fullBody.exercises.map((r) => ({ ...r })) as Parameters<typeof blocksOf>[0];
    expect(blocksOf(rows).map((b) => [b.letter, b.rows.length])).toEqual([['A', 1], ['B', 2]]);
  });

  it('with nothing set this week the strip is the bare week with today marked', () => {
    const week = trainWeek([], today);
    expect(week.total).toBe(0);
    expect(week.days).toHaveLength(7);
    expect(week.days.filter((d) => d === 'today')).toHaveLength(1);
    expect(week.dates).toContain(dateNum(today));
  });
});
