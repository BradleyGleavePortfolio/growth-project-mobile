/**
 * TRAIN-DONE: what stands on Train once today's workout is done, on a day without one, and between two of one day. No large
 * "Start workout" for another day, and the next workout is one quiet row. Today is Thursday 2026-12-31.
 */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { TrainDay, featuredWorkout, type TrainWorkout } from '../TrainToday';

jest.mock('@react-navigation/native', () => {
  const ReactLib = jest.requireActual('react');
  return {
    useNavigation: () => ({ navigate: jest.fn() }),
    useFocusEffect: (cb: () => undefined | (() => void)) => { ReactLib.useEffect(() => cb(), [cb]); },
  };
});
jest.mock('../../../../components/workout/RefusedWorkoutCard', () => () => null);
jest.mock('../../../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [{ coach_id: 'coach', name: 'Sam Rivera' }] }) }));
jest.mock('../../../../hooks/useExerciseNames', () => ({ useExerciseNames: () => ({ names: { squat: 'Back squat' }, loading: false }) }));
jest.mock('../../../../storage/activeWorkoutSession', () => ({ loadActiveWorkoutSession: async () => null }));
jest.mock('../../../../config/featureFlags', () => ({ featureFlags: { clientTrainV2: true } }));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, useFonts: () => [true] }));

const THU = '2026-12-31';
const noon = `${THU}T12:00:00`;
const workout = (id: string, day: string, name = 'Session A', extra: object = {}) => ({
  id, workout_plan_id: 'p', client_id: 'c1', assigned_by_coach_id: 'coach', scheduled_for: `${day}T00:00:00.000Z`, started_at: null, completed_at: null, skipped_at: null,
  post_rpe: null, post_notes: null, snapshot_source: true, snapshot: { plan_name: `Week 1 · Gentle Start · ${name}`, plan_type: 'strength' },
  workout_plan: { id: 'p', name, type: 'strength', duration_estimate_minutes: 25, exercises: [] },
  exercises: [{ exercise_external_id: 'squat', order: 1, sets: 3, reps_or_duration_seconds: 8, weight_lbs: 35, rest_seconds: 60, superset_group_id: null, notes: null }],
  ...extra,
}) as unknown as TrainWorkout;
const sets = (...status: string[]) => ({ exercises: [{ exerciseName: 'Back squat', sets: status.map((s) => ({ status: s })) }] });
const done = { started_at: noon, completed_at: noon, completion_payload: sets('completed', 'completed', 'not_done') };
const thu = workout('thu', THU);
const fri = workout('fri', '2027-01-01');
const sun = workout('sun', '2027-01-03', 'Session B');

const onStart = jest.fn();
const onOpen = jest.fn();
const train = (rows: TrainWorkout[], more: Partial<React.ComponentProps<typeof TrainDay>> = {}) => render(
  <TrainDay workout={featuredWorkout(rows, THU)} rows={rows} hasAny={rows.length > 0} state="ready" coachless={false} coachId="coach" userId="c1"
    onStart={onStart} onOpen={onOpen} onRetry={jest.fn()} today={THU} {...more} />,
);
type Node = { props?: { testID?: string }; children?: Array<Node | string> | null };
const words = (n: Node | Node[] | string | null | undefined): string[] => (typeof n === 'string' ? [n] : Array.isArray(n) ? n.flatMap(words) : (n?.children ?? []).flatMap(words));
const lines = (view: { toJSON: () => unknown }) => words(view.toJSON() as Node).filter((w) => /\w/.test(w)); // without the icons
beforeEach(() => { onStart.mockClear(); onOpen.mockClear(); });

it("today's workout is done: its name, what was done, and tomorrow's as a quiet row; no Start workout", async () => {
  const view = await train([{ ...thu, ...done } as TrainWorkout, fri]);
  expect(lines(view)).toEqual(['Today', 'Session A', 'Done · 2 sets', 'See the workout', 'Next: tomorrow, Session A']);
  expect(view.queryByTestId('train-start')).toBeNull();
  await fireEvent.press(view.getByText('See the workout'));
  expect(onOpen).toHaveBeenLastCalledWith('thu');
  await fireEvent.press(view.getByTestId('train-next'));
  expect(onOpen).toHaveBeenLastCalledWith('fri');
  expect(onStart).not.toHaveBeenCalled();
});

it('the minutes are those of the saved workout: from this phone, or from the history', async () => {
  const here = await train([{ ...thu, ...done, done_minutes: 32 } as TrainWorkout]);
  expect(here.getByText('Done · 2 sets · 32 min')).toBeTruthy();
  await here.unmount();
  const saved = [{ id: 'w1', duration_minutes: 41, exercises: [{ sets_completed: 1, plan_assignment_id: 'thu' }, { sets_completed: 2 }] }, { id: 'w0', duration_minutes: 9, exercises: [{ sets_completed: 5 }] }];
  const there = await train([{ ...thu, ...done } as TrainWorkout], { saved });
  expect(there.getByText('Done · 3 sets · 41 min')).toBeTruthy();
});

it('done, and nobody knows more: "Done" alone', async () => {
  const view = await train([{ ...thu, ...done, completion_payload: null } as TrainWorkout]);
  expect(lines(view)).toEqual(['Today', 'Session A', 'Done', 'See the workout']);
});

it('no workout today: Nothing planned today, and the next one by its day', async () => {
  const view = await train([sun]);
  expect(lines(view)).toEqual(['Today', 'Nothing planned today', 'Next: Sunday, Jan 3, Session B']);
  expect(view.queryByTestId('train-start')).toBeNull();
});

it('two on one day: the second leads and says so, and the first stands over it as done', async () => {
  const view = await train([{ ...thu, ...done } as TrainWorkout, workout('two', THU)]);
  expect(lines(view).slice(0, 5)).toEqual(['Session A', 'Done · 2 sets', 'Second workout today', 'Session A', 'Start workout']);
  await fireEvent.press(view.getByTestId('train-start'));
  expect(onStart).toHaveBeenLastCalledWith(expect.objectContaining({ assignmentId: 'two' }));
});

it('both of one day done: Today stands once over them', async () => {
  const view = await train([{ ...thu, ...done } as TrainWorkout, workout('two', THU, 'Session B', { ...done, completion_payload: null })]);
  expect(lines(view)).toEqual(['Today', 'Session A', 'Done · 2 sets', 'See the workout', 'Session B', 'Done', 'See the workout']);
});

it("tomorrow's workout done today is named by its own day", async () => {
  const view = await train([{ ...fri, ...done } as TrainWorkout, sun]);
  expect(lines(view)).toEqual(['Fri, Jan 1', 'Session A', 'Done · 2 sets', 'See the workout', 'Next: Sunday, Jan 3, Session B']);
});

it('while it loads, nothing says Start workout', async () => {
  const view = await train([], { state: 'loading' });
  expect(view.queryByText('Start workout')).toBeNull();
});
