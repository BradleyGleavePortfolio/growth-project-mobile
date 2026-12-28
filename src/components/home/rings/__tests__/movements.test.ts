/**
 * RINGS-TODAY-M: Home's third ring, the movements of today, done of assigned. The sessions here are made and changed with
 * the logger's own functions, so the count reads what the logger writes.
 */
import { movementsDial, type MovementReads } from '../movements';
import type { ClientWorkoutAssignmentWithPlan } from '../../../../api/workoutBuilderApi';
import type { UnsentCompletion } from '../../../../offline';
import type { SessionExercise } from '../../../../screens/client/active-workout/types';
import { assignedWork } from '../../../../screens/client/active-workout/assignedWork';
import { addExercise, completedExercisePayload, moveExercise, newSessionExercise, swapExercise } from '../../../../screens/client/active-workout/sessionQuality';
import { withoutLone } from '../../../../screens/client/active-workout/supersetRounds';
import type { PersistedActiveWorkoutSession } from '../../../../storage/activeWorkoutSession';
import { assignmentPrescription } from '../../../../utils/workout/assignmentPrescription';
import { buildActiveWorkoutExercises } from '../../../../utils/workout/buildActiveWorkout';
import type { PickerExercise } from '../../../../utils/workout/exerciseSearch';
import { workoutSaveDay } from '../../../../utils/workout/workoutDay';
import { routineSessionExercises } from '../../../../utils/workout/workoutLogging';

const today = '2026-05-02';
const at = (day: string, clock = '10:00:00') => new Date(`${day}T${clock}`).getTime();
const LIFTS = ['bench press', 'barbell row', 'overhead press', 'lat pulldown', 'leg press', 'calf raise', 'plank', 'face pull', 'hip thrust', 'step up', 'dip', 'curl'];

type Row = { sets?: number; superset?: string; id?: string };
/** A coach's workout as GET /assignments/me gives it: the frozen rows, without plan-row ids unless `id` is named. */
function given(id: string, rows: number | Row[], extra: Record<string, unknown> = {}): ClientWorkoutAssignmentWithPlan {
  const list = typeof rows === 'number' ? Array.from({ length: rows }, (): Row => ({})) : rows;
  return {
    id, scheduled_for: `${today}T00:00:00.000Z`, completed_at: null, skipped_at: null, snapshot_source: true,
    snapshot: { plan_name: 'Upper A', plan_type: 'strength' }, workout_plan: { id: `p-${id}`, name: 'Upper A', type: 'strength', exercises: [] },
    exercises: list.map((r, i) => ({
      ...(r.id ? { id: r.id } : {}), exercise_external_id: LIFTS[i].replace(/ /g, '-'), order: i + 1, sets: r.sets ?? 3,
      reps_or_duration_seconds: 8, weight_lbs: 100, rest_seconds: 90, superset_group_id: r.superset ?? null, notes: null,
    })),
    ...extra,
  } as unknown as ClientWorkoutAssignmentWithPlan;
}

const mark = (list: SessionExercise[], index: number, sets = Infinity): SessionExercise[] =>
  list.map((e, i) => (i === index ? { ...e, sets: e.sets.map((s, k) => (k < sets ? { ...s, completed: true } : s)) } : e));
const markAll = (list: SessionExercise[], indexes: number[]) => indexes.reduce((l, i) => mark(l, i), list);
const lift = (name: string): PickerExercise => ({ id: `seed:${name}`, name, equipment: 'barbell', muscle: 'chest' });

/** The workout under way on this phone, as the logger saves it; `change` is what the client did in it. */
function underWay(a: ClientWorkoutAssignmentWithPlan | null, change: (list: SessionExercise[]) => SessionExercise[] = (l) => l,
  { startedAtMs = at(today), logDay, routine }: { startedAtMs?: number; logDay?: string; routine?: string } = {}): PersistedActiveWorkoutSession {
  const exercisesJson = routine ?? (a ? JSON.stringify(buildActiveWorkoutExercises(assignmentPrescription(a))) : '[]');
  return {
    version: 1, startedAtMs, updatedAtMs: startedAtMs + 1, routineName: a ? 'Upper A' : 'Quick Workout', exercisesJson, idempotencyKey: 'k',
    ...(a ? { assignmentId: a.id } : {}), ...(logDay ? { logDay } : {}), sessionExercises: change(routineSessionExercises(exercisesJson)),
  };
}

/** The exercises it opened with. */
const begin = (a: ClientWorkoutAssignmentWithPlan) => routineSessionExercises(underWay(a).exercisesJson);
/** What Finish writes for the coach's workout (ActiveWorkoutScreen, completionPayload). */
const completion = (w: PersistedActiveWorkoutSession) => ({ exercises: assignedWork(w.sessionExercises, routineSessionExercises(w.exercisesJson)) });
/** What it wrote before LINE-MENU-M: nothing of the plan's numbers, nor of what was taken out. */
const olderCompletion = ({ sessionExercises: list }: PersistedActiveWorkoutSession) => ({
  exercises: list.map((e) => ({
    exerciseName: e.exerciseName, workoutPlanExerciseId: e.workoutPlanExerciseId ?? null,
    sets: e.sets.map((s, i) => ({ set_index: i + 1, status: s.completed ? 'completed' : 'skipped', actual_reps: s.reps, actual_weight_lbs: s.weight })),
  })),
});
/** The same workout finished and still on this phone (listUnsentCompletions). */
function waiting(session: PersistedActiveWorkoutSession, serverId: string | null = null): UnsentCompletion {
  const trained = session.sessionExercises.filter((e) => e.sets.some((s) => s.completed));
  return {
    key: `u1:${session.startedAtMs}`, day: workoutSaveDay(session.startedAtMs, session.logDay), serverId, refused: false, assignmentId: session.assignmentId ?? null,
    payload: session.assignmentId ? completion(session) : null,
    exercises: trained.map((e) => completedExercisePayload(e, session.assignmentId)),
  };
}
/** The same workout as GET /workouts gives it once it is sent. */
const stored = (session: PersistedActiveWorkoutSession, id = 'w1') => {
  const { day, exercises } = waiting(session);
  return { id, date: `${day}T00:00:00.000Z`, created_at: new Date(session.startedAtMs).toISOString(), exercises: exercises as never };
};

const dial = (reads: Partial<MovementReads>) => movementsDial({ today, assignments: [], history: [], active: null, unsent: [], ...reads });
const said = (reads: Partial<MovementReads>) => { const v = dial(reads); return `${v.value} ${v.unit}${v.sub ? `, ${v.sub}` : ''}`; };

describe('during a workout', () => {
  const a = given('a1', 8);
  const adding = (l: SessionExercise[]) => addExercise(l, lift('Leg Curl'), begin(a));

  it('0 of 8 before it is started, and once it is open with nothing marked', () => {
    expect(dial({ assignments: [a] })).toEqual({ value: '0 of 8', unit: 'done', sub: '', progress: 0 });
    expect(said({ assignments: [a], active: underWay(a) })).toBe('0 of 8 done');
  });

  it('3 of 8 with three exercises marked, by the saved workout alone', () => {
    expect(dial({ assignments: [a], active: underWay(a, (l) => markAll(l, [0, 1, 2])) })).toEqual({ value: '3 of 8', unit: 'done', sub: '', progress: 3 / 8 });
  });

  it('an exercise with one set missing is not done', () => {
    expect(said({ assignments: [a], active: underWay(a, (l) => mark(markAll(l, [0, 1]), 2, 2)) })).toBe('2 of 8 done');
  });

  // LINE-MENU-M, the owner: "a coach can tell he assigned something and you did not do it".
  it('a set taken away and the rest marked is not done: the coach asked for it', () => {
    const less = (at: number) => (l: SessionExercise[]) => mark(l.map((e, i) => (i === at ? { ...e, sets: e.sets.slice(1) } : e)), at);
    expect(said({ assignments: [a], active: underWay(a, less(4)) })).toBe('0 of 8 done');
    // One the client added after it does not stand for the missing set.
    expect(said({ assignments: [a], active: underWay(a, (l) => mark(adding(less(7)(l)), 8)) })).toBe('0 of 8 done');
  });

  it('a set more than the coach asked for, and all marked: done', () => {
    expect(said({ assignments: [a], active: underWay(a, (l) => mark(l.map((e, i) => (i === 4 ? { ...e, sets: [...e.sets, e.sets[0]] } : e)), 4)) })).toBe('1 of 8 done');
  });

  it('an exercise without a set left is not done', () => {
    expect(said({ assignments: [a], active: underWay(a, (l) => mark(l.map((e, i) => (i === 0 ? { ...e, sets: [] } : e)), 1)) })).toBe('1 of 8 done');
  });

  it('an exercise the client added never raises the total, nor the count', () => {
    expect(said({ assignments: [a], active: underWay(a, (l) => mark(adding(mark(l, 0)), 8)) })).toBe('1 of 8 done');
    const all = underWay(a, (l) => markAll(adding(l), [0, 1, 2, 3, 4, 5, 6, 7, 8]));
    expect(said({ assignments: [a], active: all })).toBe('8 of 8 done');
  });

  it('an exercise taken out of the workout is not done, and the total stays', () => {
    expect(said({ assignments: [a], active: underWay(a, (l) => withoutLone(markAll(l, [0, 1, 2, 3, 4, 5, 6]).filter((_, i) => i !== 7))) })).toBe('7 of 8 done');
    // Nor does one the client added stand for it.
    expect(said({ assignments: [a], active: underWay(a, (l) => mark(adding(l.slice(0, 7)), 7)) })).toBe('0 of 8 done');
  });

  it('a workout begun in an older app: what was added in this one stands for no exercise of the coach', () => {
    const older = (l: SessionExercise[]) => [...adding(l.slice(0, 7)), newSessionExercise(lift('Dips'))];
    expect(said({ assignments: [a], active: underWay(a, (l) => mark(older(l), 7)) })).toBe('0 of 8 done');
    expect(said({ assignments: [a], active: underWay(a, (l) => mark(older(l), 8)) })).toBe('1 of 8 done');
  });

  it('the coach changes the day meanwhile: the workout stands as it was begun, as on its own page', () => {
    const newer = given('a1', 10);
    expect(said({ assignments: [newer], active: underWay(a, (l) => markAll(l, [0, 1, 2])) })).toBe('3 of 8 done');
    // The coach's save gives the same rows new numbers.
    const renumbered = { ...a, exercises: a.exercises!.map((e) => ({ ...e, order: e.order + 20 })) };
    expect(said({ assignments: [renumbered], active: underWay(a, (l) => markAll(l, [0, 1, 2])) })).toBe('3 of 8 done');
  });

  it('two exercises of a superset are two movements', () => {
    const pair = given('a1', [{ superset: 'x' }, { superset: 'x' }, {}]);
    expect(said({ assignments: [pair], active: underWay(pair, (l) => mark(l, 0)) })).toBe('1 of 3 done');
    expect(said({ assignments: [pair], active: underWay(pair, (l) => markAll(l, [0, 1])) })).toBe('2 of 3 done');
  });
});

describe('after a swap', () => {
  const a = given('a1', 8);
  const swapped = (list: SessionExercise[], index: number, name: string) => swapExercise(list, index, lift(name), begin(a));

  it('before a set: the new exercise stands for the row', () => {
    expect(said({ assignments: [a], active: underWay(a, (l) => swapped(l, 2, 'Dips')) })).toBe('0 of 8 done');
    expect(said({ assignments: [a], active: underWay(a, (l) => mark(swapped(l, 2, 'Dips'), 2)) })).toBe('1 of 8 done');
  });

  it('after one set of three: not done until the new one is, and then one movement', () => {
    const half = (l: SessionExercise[]) => swapped(mark(l, 2, 1), 2, 'Dips');
    expect(said({ assignments: [a], active: underWay(a, half) })).toBe('0 of 8 done');
    expect(said({ assignments: [a], active: underWay(a, (l) => mark(half(l), 3, 1)) })).toBe('0 of 8 done');
    expect(said({ assignments: [a], active: underWay(a, (l) => mark(half(l), 3)) })).toBe('1 of 8 done');
  });

  it('twice on the way: all three stand for one movement', () => {
    const twice = (l: SessionExercise[]) => swapped(mark(swapped(mark(l, 0, 1), 0, 'Dips'), 1, 1), 1, 'Cable Fly');
    expect(underWay(a, twice).sessionExercises).toHaveLength(10);
    expect(said({ assignments: [a], active: underWay(a, twice) })).toBe('0 of 8 done');
    expect(said({ assignments: [a], active: underWay(a, (l) => mark(twice(l), 2)) })).toBe('1 of 8 done');
    // The first swap before a set, the second after one.
    const gone = (l: SessionExercise[]) => swapped(mark(swapped(l, 0, 'Dips'), 0, 1), 0, 'Cable Fly');
    expect(said({ assignments: [a], active: underWay(a, gone) })).toBe('0 of 8 done');
    expect(said({ assignments: [a], active: underWay(a, (l) => mark(gone(l), 1)) })).toBe('1 of 8 done');
  });

  it('a swapped exercise and an added one: the added one stands for nobody', () => {
    const both = (l: SessionExercise[]) => addExercise(swapped(l, 7, 'Dips'), lift('Leg Curl'), begin(a));
    expect(said({ assignments: [a], active: underWay(a, (l) => mark(both(l), 8)) })).toBe('0 of 8 done');
    expect(said({ assignments: [a], active: underWay(a, (l) => markAll(both(l), [7, 8])) })).toBe('1 of 8 done');
  });

  it('moved to another place, before or after the swap, it still counts once', () => {
    const moved = (l: SessionExercise[]) => moveExercise(swapped(l, 2, 'Dips'), 2, 1);
    expect(said({ assignments: [a], active: underWay(a, (l) => markAll(moved(l), [2, 3])) })).toBe('2 of 8 done');
  });

  it('in a superset: the one swapped away counts alone only when the coach\'s sets were done with it', () => {
    const pair = given('a1', [{ superset: 'x' }, { superset: 'x' }, {}]);
    const part = (l: SessionExercise[]) => swapped(mark(l, 0, 1), 0, 'Dips');
    expect(underWay(pair, part).sessionExercises[0].swappedAway).toBe(true);
    expect(said({ assignments: [pair], active: underWay(pair, part) })).toBe('0 of 3 done');
    expect(said({ assignments: [pair], active: underWay(pair, (l) => mark(part(l), 1)) })).toBe('1 of 3 done');
    // As after Finish and as the coach reads it: three sets were asked, three were done.
    const full = (l: SessionExercise[]) => swapped(mark(l, 0), 0, 'Dips');
    expect(said({ assignments: [pair], active: underWay(pair, full) })).toBe('1 of 3 done');
    expect(said({ assignments: [pair], active: underWay(pair, (l) => mark(full(l), 1)) })).toBe('1 of 3 done');
    // The new one taken out again.
    expect(said({ assignments: [pair], active: underWay(pair, (l) => full(l).filter((_, i) => i !== 1)) })).toBe('1 of 3 done');
    expect(said({ assignments: [pair], active: underWay(pair, (l) => part(l).filter((_, i) => i !== 1)) })).toBe('0 of 3 done');
  });
});

describe('finished: the number does not move on its way to the server', () => {
  const a = given('a1', 8);
  const dips = (l: SessionExercise[], at: number) => swapExercise(l, at, lift('Dips'), begin(a));
  const curl = (l: SessionExercise[]) => addExercise(l, lift('Leg Curl'), begin(a));
  const less = (l: SessionExercise[], at: number, n = 1) => l.map((e, i) => (i === at ? { ...e, sets: e.sets.slice(n) } : e));
  /** The coach's own exercise from further down, picked while its row still waits there. */
  const waits = (l: SessionExercise[], at: number, from: number) => swapExercise(l, at, lift(begin(a)[from].exerciseName), begin(a));
  const cases: [string, ClientWorkoutAssignmentWithPlan, (l: SessionExercise[]) => SessionExercise[], string][] = [
    ['all done', a, (l) => markAll(l, [0, 1, 2, 3, 4, 5, 6, 7]), '8 of 8 done'],
    ['finished with five', a, (l) => markAll(l, [0, 1, 2, 3, 4]), '5 of 8 done'],
    ['one set left open', a, (l) => mark(markAll(l, [0, 1]), 2, 2), '2 of 8 done'],
    ['a set taken away', a, (l) => mark(l.map((e, i) => (i === 0 ? { ...e, sets: e.sets.slice(1) } : e)), 0), '0 of 8 done'],
    ['swapped before a set', a, (l) => mark(dips(l, 2), 2), '1 of 8 done'],
    ['swapped after a set, the new one left', a, (l) => dips(mark(l, 2, 1), 2), '0 of 8 done'],
    ['swapped after a set, the new one done', a, (l) => mark(dips(mark(l, 2, 1), 2), 3), '1 of 8 done'],
    ['swapped after a set, and a set of the new one taken away', a, (l) => mark(dips(mark(l, 2, 1), 2).map((e, i) => (i === 3 ? { ...e, sets: e.sets.slice(1) } : e)), 3), '0 of 8 done'],
    ['one added', a, (l) => mark(curl(mark(l, 0)), 8), '1 of 8 done'],
    ['one taken out', a, (l) => mark(l.filter((_, i) => i !== 1), 0), '1 of 8 done'],
    ['one taken out, and one added', a, (l) => mark(curl(l.slice(0, 7)), 7), '0 of 8 done'],
    ['one swapped and left, and one added and moved before it', a, (l) => mark(moveExercise(curl(dips(l, 7)), 8, -1), 7), '0 of 8 done'],
    ['one taken out and added again', a, (l) => mark(addExercise(l.slice(1), lift(l[0].exerciseName), begin(a)), 7), '1 of 8 done'],
    ['a set of one taken away, nothing of it done, the next one swapped and done', a, (l) => mark(dips(less(l, 2), 3), 3), '1 of 8 done'],
    ['swapped after a set, the new one moved on past another, both done', a, (l) => markAll(moveExercise(dips(mark(l, 2, 1), 2), 3, 1), [3, 4]), '2 of 8 done'],
    ['swapped with all its sets done, the new one left and moved before it', a, (l) => moveExercise(dips(mark(l, 2), 2), 3, -1), '1 of 8 done'],
    ['swapped after a set, that set taken away, one more of the new one', a, (l) => mark(less(dips(mark(l, 2, 1), 2).map((e, i) => (i === 3 ? { ...e, sets: [...e.sets, e.sets[0]] } : e)), 2), 3), '1 of 8 done'],
    ['in a superset with every round done, the new one left', given('a1', [{ superset: 'x' }, { superset: 'x' }, {}]), (l) => swapExercise(mark(l, 0), 0, lift('Dips'), l), '1 of 3 done'],
    ['swapped for one that waits further down, and done there', a, (l) => mark(waits(l, 2, 5), 2), '1 of 8 done'],
    ['swapped for one that waits further down, both done', a, (l) => markAll(waits(l, 2, 5), [2, 5]), '2 of 8 done'],
    ['added while it waits, and the added one done', a, (l) => mark(addExercise(l, lift(l[5].exerciseName), begin(a)), 8), '1 of 8 done'],
    ['rows with a plan-row id', given('a1', [{ id: 'r1' }, { id: 'r2' }, { id: 'r3' }]), (l) => markAll(l, [0, 2]), '2 of 3 done'],
  ];
  it.each(cases)('%s', (_name, plan, change, words) => {
    const session = underWay(plan, change);
    expect(said({ assignments: [plan], active: session })).toBe(words); // under way
    expect(said({ assignments: [plan], unsent: [waiting(session)] })).toBe(words); // waiting on the phone, or refused
    expect(said({ assignments: [plan], unsent: [waiting(session, 'w1')], history: [stored(session)] })).toBe(words); // the workout is stored, the finish is not
    const done = { ...plan, completed_at: `${today}T18:00:00Z`, completion_payload: completion(session) };
    expect(said({ assignments: [done], history: [stored(session)] })).toBe(words); // sent
  });

  // Each save of the day gives the coach's rows new numbers.
  it('the coach saves the day while the client trains: the number that was done stays, until the finish is sent and the day is read again', () => {
    const renumbered = { ...a, exercises: a.exercises!.map((e) => ({ ...e, order: e.order + 20 })) };
    const fewer = { ...renumbered, exercises: renumbered.exercises.slice(0, 6) };
    const all = underWay(a, (l) => markAll(l, [0, 1, 2, 3, 4, 5, 6, 7]));
    const some = underWay(a, (l) => mark(dips(less(markAll(l, [0, 1]), 1), 3), 3));
    for (const now of [renumbered, fewer]) {
      for (const [session, words] of [[all, '8 of 8 done'], [some, '2 of 8 done']] as const) {
        expect(said({ assignments: [now], active: session })).toBe(words);
        expect(said({ assignments: [now], unsent: [waiting(session)] })).toBe(words);
        expect(said({ assignments: [{ ...now, completed_at: `${today}T18:00:00Z`, completion_payload: completion(session) }] })).toBe(words);
      }
    }
  });

  it('finished in an older app: read by the names, as before', () => {
    const read = (change: (l: SessionExercise[]) => SessionExercise[]) => said({ assignments: [{ ...a, completed_at: `${today}T18:00:00Z`, completion_payload: olderCompletion(underWay(a, change)) }] });
    expect(read((l) => markAll(l, [0, 1, 2, 3, 4, 5, 6, 7]))).toBe('8 of 8 done');
    expect(read((l) => mark(curl(mark(dips(l, 2), 2)), 0))).toBe('2 of 8 done');
  });

  it('the same lift twice in one workout is told apart by its place', () => {
    const twice = given('a1', 3);
    twice.exercises![2].exercise_external_id = twice.exercises![0].exercise_external_id;
    const session = underWay(twice, (l) => markAll(l, [0, 1]));
    const done = { ...twice, completed_at: `${today}T18:00:00Z`, completion_payload: completion(session) };
    expect(said({ assignments: [done] })).toBe('2 of 3 done');
  });

  it.each([['none', undefined], ['null', null], ['no list', { note: 'x' }], ['an empty list', { exercises: [] }], ['rows without sets', { exercises: [{ exerciseName: 'Bench Press' }] }]])(
    'finished on the server with a payload nobody can read (%s): all done', (_n, completion_payload) => {
      expect(said({ assignments: [{ ...a, completed_at: `${today}T18:00:00Z`, completion_payload }] })).toBe('8 of 8 done');
    });

  it('the phone wins over an older list; a workout opened again with nothing marked does not undo a finished one', () => {
    const session = underWay(a, (l) => markAll(l, [0, 1, 2]));
    const done = { ...a, completed_at: `${today}T18:00:00Z`, completion_payload: completion(underWay(a, (l) => markAll(l, [0, 1, 2, 3, 4, 5, 6, 7]))) };
    expect(said({ assignments: [a], active: session, unsent: [waiting(underWay(a, (l) => mark(l, 0), { startedAtMs: at(today, '08:00:00') }))] })).toBe('3 of 8 done');
    expect(said({ assignments: [done], active: underWay(a) })).toBe('8 of 8 done');
  });
});

describe('two workouts, a day left, another day', () => {
  const morning = given('a1', 8);
  const evening = given('a2', 4);

  it('two today, one finished: 8 of 12, and the line under it counts the workouts', () => {
    const session = underWay(morning, (l) => markAll(l, [0, 1, 2, 3, 4, 5, 6, 7]));
    expect(dial({ assignments: [morning, evening], unsent: [waiting(session)] })).toEqual({ value: '8 of 12', unit: 'done', sub: '2 workouts', progress: 8 / 12 });
  });

  it('more done in one than was asked never stands for the other', () => {
    const more = underWay(evening, (l) => markAll([...l, newSessionExercise(lift('Leg Curl')), newSessionExercise(lift('Cable Fly'))], [0, 1, 2, 3, 4, 5]));
    expect(said({ assignments: [morning, evening], active: more })).toBe('4 of 12 done, 2 workouts');
  });

  it('a workout the client left (skipped) does not count', () => {
    expect(said({ assignments: [morning, { ...evening, skipped_at: `${today}T08:00:00Z` }] })).toBe('0 of 8 done');
    expect(said({ assignments: [{ ...evening, skipped_at: `${today}T08:00:00Z` }] })).toBe('Rest day');
  });

  it('only today: yesterday, tomorrow and a workout moved away do not count; one moved to today does', () => {
    const on = (day: string, id: string, n: number) => given(id, n, { scheduled_for: `${day}T00:00:00.000Z` });
    expect(said({ assignments: [on('2026-05-01', 'y', 5), on('2026-05-03', 't', 6)] })).toBe('Rest day');
    expect(said({ assignments: [on('2026-05-01', 'y', 5), morning, on('2026-05-03', 't', 6)] })).toBe('0 of 8 done');
    expect(said({ assignments: [{ ...on('2026-05-01', 'y', 5), scheduled_for: today }] })).toBe('0 of 5 done');
  });

  it("yesterday's workout finished after midnight stays on yesterday", () => {
    const yesterday = given('y', 5, { scheduled_for: '2026-05-01T00:00:00.000Z' });
    const session = underWay(yesterday, (l) => markAll(l, [0, 1, 2, 3, 4]), { startedAtMs: at('2026-05-01', '23:30:00') });
    expect(said({ assignments: [yesterday, morning], unsent: [waiting(session)] })).toBe('0 of 8 done');
    for (const reads of [{ active: session }, { unsent: [waiting(session)] }, { history: [stored(session)] }]) {
      expect(said({ assignments: [yesterday], ...reads })).toBe('Rest day');
    }
  });

  it('a workout without an exercise on it is no rest day', () => {
    expect(said({ assignments: [given('a1', 0)] })).toBe('0 done');
  });
});

describe('nothing assigned today', () => {
  const plan = [given('y', 5, { scheduled_for: '2026-04-20T00:00:00.000Z' })];
  const routine = JSON.stringify(LIFTS.slice(0, 5).map((exerciseName) => ({ exerciseId: exerciseName, exerciseName, sets: 3, reps: 8, restSec: 60 })));
  const own = (change: (l: SessionExercise[]) => SessionExercise[], startedAtMs = at(today)) => underWay(null, change, { routine, startedAtMs });
  const five = own((l) => markAll(l, [0, 1, 2, 3, 4]));

  it('with a plan a rest day; without one 0 done; both rings empty', () => {
    expect(dial({ assignments: plan })).toEqual({ value: 'Rest', unit: 'day', sub: '', progress: 0 });
    expect(dial({ assignments: [] })).toEqual({ value: '0', unit: 'done', sub: '', progress: 0 });
  });

  it("the client's own workout counts, under way, waiting and sent, once each time", () => {
    expect(dial({ assignments: plan, active: five })).toEqual({ value: '5', unit: 'done', sub: '', progress: 1 });
    expect(said({ assignments: plan, unsent: [waiting(five)] })).toBe('5 done');
    expect(said({ assignments: plan, history: [stored(five)] })).toBe('5 done');
    // Sent, but the answer has not reached the phone; or stored, with a change of it waiting.
    expect(said({ assignments: plan, unsent: [waiting(five)], history: [stored(five)] })).toBe('5 done');
    expect(said({ assignments: plan, unsent: [waiting(own((l) => markAll(l, [0, 1, 2, 3])), 'w1')], history: [stored(five)] })).toBe('4 done');
    expect(said({ assignments: [], history: [stored(five)] })).toBe('5 done');
  });

  it('under way with nothing marked is no rest day, and an empty ring', () => {
    expect(dial({ assignments: plan, active: own((l) => l) })).toEqual({ value: '0', unit: 'done', sub: '', progress: 0 });
  });

  it('refused, and still open in the logger: one workout, as it stands there', () => {
    const more = { ...five, sessionExercises: markAll(five.sessionExercises, [0]) };
    expect(said({ assignments: plan, active: more, unsent: [waiting(five)] })).toBe('5 done');
    const a = given('a1', 8);
    const [then, now] = [underWay(a, (l) => markAll(l, [0, 1])), underWay(a, (l) => markAll(l, [0, 1, 2]))];
    expect(said({ assignments: [a], active: now, unsent: [waiting(then)] })).toBe('3 of 8 done');
  });

  it('two own workouts add up', () => {
    const later = own((l) => markAll(l, [0, 1]), at(today, '17:00:00'));
    expect(said({ assignments: plan, unsent: [waiting(later)], history: [stored(five)] })).toBe('7 done, 2 workouts');
  });

  it('a missed day logged today counts on its own day; without a day named, on today', () => {
    const missed = given('y', 5, { scheduled_for: '2026-04-30T00:00:00.000Z' });
    const done = (l: SessionExercise[]) => markAll(l, [0, 1, 2, 3, 4]);
    expect(said({ assignments: [missed], unsent: [waiting(underWay(missed, done, { logDay: '2026-04-30' }))] })).toBe('Rest day');
    expect(said({ assignments: [missed], active: underWay(missed, done, { logDay: '2026-04-30' }) })).toBe('Rest day');
    expect(said({ assignments: [missed], active: underWay(missed, done) })).toBe('5 done');
  });

  it("today's own workout never hides what the coach assigned", () => {
    expect(said({ assignments: [given('a1', 8)], active: five })).toBe('0 of 8 done');
  });
});

describe('not read, or the read failed: a dash, never a zero', () => {
  const dash = { value: '\u2014', unit: 'done', sub: '', progress: 0 };
  const a = given('a1', 8);

  it('the list of workouts', () => expect(dial({ assignments: null })).toEqual(dash));

  it("the phone's own finished workouts: nobody can say that an open workout is not one of them", () => {
    expect(dial({ assignments: [a], unsent: null })).toEqual(dash);
    expect(dial({ assignments: [], unsent: null })).toEqual(dash);
    expect(said({ assignments: [{ ...a, completed_at: `${today}T18:00:00Z` }], unsent: null })).toBe('8 of 8 done');
    // The workout under way is kept elsewhere, and is read.
    expect(said({ assignments: [a], active: underWay(a, (l) => markAll(l, [0, 1, 2])), unsent: null })).toBe('3 of 8 done');
  });

  it("the list this phone keeps, when the server's is not read: what it knows, and no zero for what it cannot", () => {
    const b = given('b1', 4);
    const done = { ...a, completed_at: `${today}T18:00:00Z`, completion_payload: completion(underWay(a, (l) => markAll(l, [0, 1, 2, 3, 4]))) };
    const kept = (list: ClientWorkoutAssignmentWithPlan[], sentSince: string[] | null = []) => ({ assignments: null, history: null, kept: { list, sentSince } });
    const session = underWay(a, (l) => markAll(l, [0, 1, 2]));
    expect(said(kept([a]))).toBe('0 of 8 done');
    expect(said({ ...kept([a]), active: session })).toBe('3 of 8 done');
    expect(said({ ...kept([a]), unsent: [waiting(session)] })).toBe('3 of 8 done');
    expect(said(kept([done, b], ['a1']))).toBe('5 of 12 done, 2 workouts');
    expect(dial(kept([a, b], ['a1']))).toEqual(dash); // sent since, and the list does not say so
    expect(dial(kept([a], null))).toEqual(dash);
    expect(said({ ...kept([a], null), active: session })).toBe('3 of 8 done');
    expect(dial({ ...kept([a]), unsent: null })).toEqual(dash);
    // A day without one from the coach needs the saved workouts too, as ever.
    expect(dial(kept([given('t1', 8, { scheduled_for: '2026-05-03' })]))).toEqual(dash);
    // The server's own list stands before it.
    expect(said({ assignments: [b], kept: { list: [a], sentSince: [] } })).toBe('0 of 4 done');
  });

  it('the saved workouts matter only on a day without one from the coach', () => {
    expect(dial({ assignments: [], history: null })).toEqual(dash);
    expect(said({ assignments: [a], history: null })).toBe('0 of 8 done');
    // A row the server sent without its exercises cannot be counted.
    expect(dial({ assignments: [], history: [{ date: today }] })).toEqual(dash);
  });
});
