jest.mock('../startedWorkout', () => jest.requireActual('../startedWorkout.lsmain'));
/**
 * CLIENT-FRESH-READ-M, part 2: the one rule about a workout that was started on this phone, beside the coach's newest one.
 * The saved workout is built here as Start builds it.
 */
import type { AssignmentExercise, ClientWorkoutAssignmentWithPlan } from '../../../api/workoutBuilderApi';
import type { PersistedActiveWorkoutSession } from '../../../storage/activeWorkoutSession';
import { assignmentPrescription } from '../assignmentPrescription';
import { buildActiveWorkoutExercises, type SessionExerciseSeed } from '../buildActiveWorkout';
import { isInProgress, startedPlan } from '../startedWorkout';
import { routineSessionExercises } from '../workoutLogging';

type Row = AssignmentExercise;
const SQUAT: Row = {
  exercise_external_id: 'barbell-back-squat', order: 1, sets: 4, reps_or_duration_seconds: 5, unit: 'reps', weight_lbs: 185, rest_seconds: 90,
  superset_group_id: null, notes: null,
};
const PUSH: Row = { ...SQUAT, exercise_external_id: 'push-up', order: 2, weight_lbs: null };
const coachHas = (...exercises: Row[]) => ({
  id: 'wed', workout_plan_id: 'p', completed_at: null, roman_adjusted_sets: [], snapshot_source: true, snapshot: { plan_name: 'Full body A', plan_type: 'strength' },
  workout_plan: { id: 'p', name: 'Full body A', type: 'strength', exercises: [] }, exercises,
}) as unknown as ClientWorkoutAssignmentWithPlan;
const seeds = (...rows: Row[]) => buildActiveWorkoutExercises({ exercises: rows });
/** The workout as the phone keeps it after Start; `entered`: the first set is done. */
const kept = (list: SessionExerciseSeed[] | string, entered = false): PersistedActiveWorkoutSession => {
  const exercisesJson = typeof list === 'string' ? list : JSON.stringify(list);
  const sessionExercises = routineSessionExercises(exercisesJson);
  if (entered && sessionExercises[0]) sessionExercises[0].sets[0].completed = true;
  return { startedAtMs: 1, updatedAtMs: 1, routineName: 'Full body A', exercisesJson, assignmentId: 'wed', idempotencyKey: 'k', sessionExercises } as PersistedActiveWorkoutSession;
};
const plan = (...rows: Row[]) => assignmentPrescription(coachHas(...rows));

describe('nothing entered: the workout counts as in progress only while its exercises are the coach\'s', () => {
  // [what the coach changed, the newest first row, the one field of the start that is another one now]
  it.each<[string, Row, keyof SessionExerciseSeed]>([
    ['another exercise', { ...SQUAT, exercise_external_id: 'front-squat' }, 'exerciseId'],
    ['the sets', { ...SQUAT, sets: 3 }, 'sets'],
    ['the reps', { ...SQUAT, reps_or_duration_seconds: 8 }, 'reps'],
    ['the rest', { ...SQUAT, rest_seconds: 120 }, 'restSec'],
    ['the weight', { ...SQUAT, weight_lbs: 190 }, 'weightLbs'],
    ['reps to seconds', { ...SQUAT, unit: 'seconds' }, 'unit'],
    ['its place in the plan', { ...SQUAT, order: 0 }, 'planOrder'],
  ])('%s changed: it does not', (_what, newest, field) => {
    const [was, now] = [seeds(SQUAT, PUSH), seeds(newest, PUSH)];
    const other = (Object.keys(now[0]) as Array<keyof SessionExerciseSeed>).filter((k) => k !== 'exerciseName' && now[0][k] !== was[0][k]);
    expect(other).toEqual([field]); // this one field alone tells the two apart
    expect(isInProgress(kept(was), [coachHas(newest, PUSH)])).toBe(false);
    expect(isInProgress(kept(was, true), [coachHas(newest, PUSH)])).toBe(true); // a set is done: it is under way
  });

  it.each<[string, Row[], Row[]]>([
    ['an exercise added at the end', [SQUAT], [SQUAT, PUSH]],
    ['the last exercise taken out', [SQUAT, PUSH], [SQUAT]],
  ])('%s: it does not', (_what, was, now) => {
    expect(isInProgress(kept(seeds(...was)), [coachHas(...now)])).toBe(false);
  });

  it('the same exercises, or only a note changed: it does', () => {
    expect(isInProgress(kept(seeds(SQUAT, PUSH)), [coachHas(SQUAT, PUSH)])).toBe(true);
    expect(isInProgress(kept(seeds(SQUAT, PUSH)), [coachHas({ ...SQUAT, notes: 'Pause at the bottom.' }, PUSH)])).toBe(true);
  });

  // A letter for each exercise: the same letter next to each other is a superset. The ids themselves say nothing.
  it.each<[string, string, string, boolean]>([
    ['two joined', '...', 'gg.', false], ['taken apart', 'gg.', '...', false], ['another two of the three', 'gg.', '.gg', false], ['a third one joined', 'gg.', 'ggg', false],
    ['the same two, with another id', 'gg.', 'hh.', true], ['an id that stands alone joins nothing', '...', 'g.g', true],
  ])('a superset, %s: %s, then %s', (_what, was, now, counts) => {
    const rows = (ids: string) => [SQUAT, PUSH, { ...SQUAT, exercise_external_id: 'plank', order: 3 }].map((r, i) => ({ ...r, superset_group_id: ids[i] === '.' ? null : ids[i] }));
    expect(isInProgress(kept(seeds(...rows(was))), [coachHas(...rows(now))])).toBe(counts);
    expect(isInProgress(kept(seeds(...rows(was)), true), [coachHas(...rows(now))])).toBe(true); // a set is done: it is under way
    expect(startedPlan(kept(seeds(...rows(was)), true), plan(...rows(now)))?.changedSince).toBe(!counts);
  });

  // The timer reads an empty rest as 60. In a superset the longest rest that is written counts: 30 and empty rest 0:30, 30 and 60 rest 1:00.
  it.each<[string, string, Array<number | null>, Array<number | null>, boolean]>([
    ['60 where nothing stood, in a superset', 'gg', [30, null], [30, 60], false], ['the same in its first row', 'gg', [null, 30], [60, 30], false],
    ['a 60 taken out of a superset', 'gg', [30, 60], [30, null], false], ['60 where nothing stood, on a normal exercise: it rests as before', '..', [30, null], [30, 60], true],
    ['nothing', 'gg', [30, null], [30, null], true],
  ])('the coach writes a rest, %s', (_what, ids, was, now, counts) => {
    const rows = (rests: Array<number | null>) => [SQUAT, PUSH].map((r, i) => ({ ...r, rest_seconds: rests[i], superset_group_id: ids[i] === '.' ? null : ids[i] }));
    expect(isInProgress(kept(seeds(...rows(was))), [coachHas(...rows(now))])).toBe(counts);
    expect(isInProgress(kept(seeds(...rows(was)), true), [coachHas(...rows(now))])).toBe(true);
    expect(startedPlan(kept(seeds(...rows(was)), true), plan(...rows(now)))?.changedSince).toBe(!counts);
  });

  it('its name on the phone is another one than the plan row\'s: that is no change', () => {
    const named = seeds(SQUAT).map((e) => ({ ...e, exerciseName: 'High-bar squat' }));
    expect(isInProgress(kept(named), [coachHas(SQUAT)])).toBe(true);
  });
});

describe('the plan to draw while a workout is under way', () => {
  it('has the names the workout began with', () => {
    const named = seeds(SQUAT, PUSH).map((e) => (e.exerciseId === 'push-up' ? e : { ...e, exerciseName: 'High-bar squat' }));
    expect(startedPlan(kept(named, true), plan({ ...SQUAT, sets: 3 }))?.names).toEqual({ 'barbell-back-squat': 'High-bar squat', 'push-up': 'Push Up' });
  });

  it.each<[string, number | null, number]>([['left empty', null, 60], ['60 seconds', 60, 60], ['0', 0, 0], ['90 seconds', 90, 90]])(
    'a rest the coach wrote as %s reads as the coach wrote it, and the timer runs as before', (_what, written, timer) => {
      const list = seeds({ ...SQUAT, rest_seconds: written });
      expect(list[0].restSec).toBe(timer);
      expect(startedPlan(kept(list, true), plan(SQUAT))?.exercises.map((e) => e.rest_seconds)).toEqual([written]);
    });

  it('says whether the newest are others, and then has no mark, nothing taken out and no minutes', () => {
    const marked = (...rows: Row[]) => assignmentPrescription({
      ...coachHas(...rows), workout_plan: { id: 'p', name: 'Full body A', type: 'strength', duration_estimate_minutes: 55, exercises: [] },
      coach_changes: { by: 'sam', note_by: 'alex', rows: [{ order: 1, was: { weight_lbs: 180 } }], removed: [] },
    } as unknown as ClientWorkoutAssignmentWithPlan);
    const same = startedPlan(kept(seeds(SQUAT, PUSH), true), marked(SQUAT, PUSH));
    expect(same).toMatchObject({ changedSince: false, durationMinutes: 55 });
    expect([...(same?.changes.marks.keys() ?? [])]).toEqual([1]);
    const others = startedPlan(kept(seeds(SQUAT, PUSH), true), marked(SQUAT));
    expect(others).toMatchObject({ changedSince: true, durationMinutes: null, changes: { by: 'sam', removed: [] } });
    expect(others?.changes.marks.size).toBe(0);
    expect(startedPlan(kept(seeds(SQUAT), true), marked({ ...SQUAT, notes: 'Another note.' }))?.changedSince).toBe(false);
  });

  it('new numbers on the same rows are no other exercises, and the newest note is drawn', () => {
    const newest = [{ ...SQUAT, order: 5, notes: 'Another note.' }, { ...PUSH, order: 6 }];
    const drawn = startedPlan(kept(seeds(SQUAT, PUSH), true), plan(...newest));
    expect([drawn?.changedSince, drawn?.exercises.map((e) => [e.order, e.notes])]).toEqual([false, [[5, 'Another note.'], [6, null]]]);
    expect(isInProgress(kept(seeds(SQUAT, PUSH)), [coachHas(...newest)])).toBe(false); // nothing entered: the newest is started
  });

  it('nothing entered: there is none, the newest is drawn', () => {
    expect(startedPlan(kept(seeds(SQUAT)), plan(SQUAT))).toBeNull();
  });
});

it.each([['cut off', '[{"exerciseId":"barbell'], ['empty', ''], ['no list', '{"exerciseId":"barbell-back-squat"}'], ['nothing', 'null']])(
  'a saved list that cannot be read (%s): the workout still counts, and the newest is drawn', (_what, text) => {
    const saved = { ...kept(text), sessionExercises: kept(seeds(SQUAT), true).sessionExercises };
    expect(isInProgress(saved, [coachHas(SQUAT)])).toBe(true);
    expect(isInProgress(kept(text), [coachHas(SQUAT)])).toBe(true);
    expect(startedPlan(saved, plan(SQUAT))).toBeNull();
  });
