/**
 * movements: the third ring of Home, the exercises a coach planned for today, done of planned (RINGS-TODAY-M). Pure, so
 * every rule is unit tested. A workout is read where it is known best: the one under way on this phone, then one that was
 * finished here and is not yet answered by the server, then the server's list. The number is the same on all three, so it
 * does not move while a finished workout is on its way.
 *
 * A planned exercise is done when all its sets are marked, the logger's own rule (ExerciseCard), and none that the coach
 * asked for was taken out (LINE-MENU-M). One the client added counts for nobody. One that was swapped in stands for the exercise it took the place of (sessionQuality swapExercise),
 * and for no other: the workout says which. In one of an app before LINE-MENU-M it does not, and the place in the workout tells.
 */
import type { ClientWorkoutAssignmentWithPlan } from '../../../api/workoutBuilderApi';
import type { UnsentCompletion } from '../../../offline';
import { byRow } from '../../../screens/client/active-workout/sessionQuality';
import type { PersistedActiveWorkoutSession } from '../../../storage/activeWorkoutSession';
import { assignmentPrescription } from '../../../utils/workout/assignmentPrescription';
import { buildActiveWorkoutExercises } from '../../../utils/workout/buildActiveWorkout';
import { exerciseNameKey } from '../../../utils/workout/exerciseSearch';
import { assignmentDay, workoutDay, workoutSaveDay } from '../../../utils/workout/workoutDay';
import { routineSessionExercises } from '../../../utils/workout/workoutLogging';
import type { WorkoutRowLike } from '../../../utils/workout/workoutDoneToday';
import type { DialView } from './homeRings';

/** An exercise as the coach planned it. */
interface Row { name: string; sets: number; order?: number; id?: string }
/** An exercise as it stands in a workout. `order`: its number on the plan, null when the client brought it; absent when the workout does not say. `of`: the number of the row it is or stands for, null when the client added it; absent as `order`. `asked`: the sets that row asked for, in a finished workout. */
interface Part { name: string; sets: number; marked: number; order?: number | null; id?: string | null; away?: boolean; of?: number | null; asked?: number }

/** A workout this phone holds: under way, or finished and not wholly answered by the server. */
interface PhoneWork {
  assignmentId: string | null;
  day: string;
  /** The stored workout, when the server has that already. */
  serverId: string | null;
  /** The rows it began with: while it is under way they stand, whatever the coach changes (startedWorkout). Null: finished. */
  began: Row[] | null;
  /** Null: finished, and its exercises cannot be read. */
  parts: Part[] | null;
}

const isDone = (p: Part): boolean => p.sets > 0 && p.marked === p.sets;
const trained = (parts: readonly Part[] | null): Part[] => (parts ?? []).filter((p) => p.marked > 0);

/** completion_payload, as Finish writes it: every exercise of the workout with its sets. Null when it cannot be read. */
function finishedParts(payload: unknown): Part[] | null {
  const list = (payload as { exercises?: unknown } | null | undefined)?.exercises as
    { exerciseName?: string; workoutPlanExerciseId?: string | null; plan_order?: number; instead_of?: number; asked_sets?: number; sets?: { status?: string }[] }[] | undefined;
  if (!Array.isArray(list) || list.length === 0 || !list.every((e) => Array.isArray(e?.sets))) return null;
  // An app before LINE-MENU-M wrote no numbers of the plan, so it does not say whose an exercise is.
  const of = (e: (typeof list)[number]) => e.plan_order ?? e.instead_of ?? null;
  const says = list.some((e) => of(e) !== null);
  return list.map((e) => ({
    name: e.exerciseName ?? '', id: e.workoutPlanExerciseId, sets: e.sets!.length, marked: e.sets!.filter((s) => s?.status === 'completed').length,
    ...(says ? { order: e.plan_order ?? null, of: of(e), asked: e.asked_sets } : {}),
  }));
}

/** The exercises of a saved workout: only those with a set done are in it. */
const savedParts = (list: WorkoutRowLike['exercises']): Part[] =>
  (list ?? []).map((e) => ({ name: e.exercise_name ?? '', sets: e.sets_completed ?? 0, marked: e.sets_completed ?? 0 }));

/** What this phone holds, the workout under way first. */
function phoneWork(active: PersistedActiveWorkoutSession | null, unsent: readonly UnsentCompletion[]): PhoneWork[] {
  // A refused workout can still be open in the logger: it is one workout (ActiveWorkoutScreen queueKey), as it stands there.
  const finished = unsent.filter((u) => !active || !u.key.endsWith(`:${active.startedAtMs}`)).map((u): PhoneWork => ({
    assignmentId: u.assignmentId, day: u.day, serverId: u.serverId, began: null, parts: u.assignmentId ? finishedParts(u.payload) : savedParts(u.exercises),
  }));
  if (!active) return finished;
  const opened = routineSessionExercises(active.exercisesJson);
  return [{
    assignmentId: active.assignmentId ?? null, day: workoutSaveDay(active.startedAtMs, active.logDay), serverId: null,
    began: opened.map((e) => ({ name: e.exerciseName, sets: e.sets.length, order: e.planOrder })),
    parts: byRow(active.sessionExercises, opened).map((e) => ({
      name: e.exerciseName, sets: e.sets.length, marked: e.sets.filter((s) => s.completed).length, order: e.planOrder ?? null, away: e.swappedAway, of: e.planOrder ?? e.insteadOf,
    })),
  }, ...finished];
}

/** How many rows of the plan are done. */
function rowsDone(rows: readonly Row[], parts: readonly Part[]): number {
  if (parts.every((p) => p.of !== undefined)) {
    return rows.filter((row) => {
      // The coach's own first; what was swapped in is asked for the sets that one does not have.
      const its = parts.filter((p) => p.of === row.order && p.sets > 0).sort((a, b) => Number(a.order === null) - Number(b.order === null));
      let sets = 0;
      const done = its.every((p) => { const asked = sets < row.sets; sets += p.sets; return !asked || isDone(p); });
      return done && sets >= row.sets;
    }).length;
  }
  // The row of each part: by its number, else by its id, else the first free row of that name.
  const rowOf = new Map<Part, number>();
  const free = (fits: (r: Row) => boolean): number => rows.findIndex((r, i) => fits(r) && ![...rowOf.values()].includes(i));
  for (const p of parts) {
    let row = p.order === undefined ? -1 : free((r) => r.order === p.order);
    if (p.order === undefined && p.id) row = free((r) => r.id === p.id);
    if (p.order === undefined && row < 0) row = free((r) => exerciseNameKey(r.name) === exerciseNameKey(p.name));
    if (row >= 0) rowOf.set(p, row);
  }
  // What was swapped in for the sets that were left stands right after the old one: together they are the row's one movement.
  const used = new Set<Part>();
  const movementDone = (first: Part, asked: number): boolean => {
    let [last, sets, done] = [first, first.sets, isDone(first)];
    used.add(first);
    for (let i = parts.indexOf(first) + 1; i < parts.length && !rowOf.has(parts[i]) && (last.away || sets < asked); i += 1) {
      last = parts[i];
      used.add(last);
      sets += last.sets;
      done = done && isDone(last);
    }
    return done && !last.away && sets >= asked;
  };
  let count = 0;
  for (const [part, row] of rowOf) if (movementDone(part, rows[row].sets)) count += 1;
  // Swapped before a set, the old one is gone: the next exercise without a row stands for it.
  const kept = new Set(rowOf.values());
  rows.forEach((row, i) => {
    const instead = kept.has(i) ? undefined : parts.find((p) => !rowOf.has(p) && !used.has(p));
    if (instead && movementDone(instead, row.sets)) count += 1;
  });
  return count;
}

/** One of today's workouts, done of planned; null while nobody can say. `whole`: no finish of it can be missing here. */
function movementsOf(a: ClientWorkoutAssignmentWithPlan, phone: PhoneWork[], whole: boolean): { done: number; of: number } | null {
  const rows: Row[] = buildActiveWorkoutExercises(assignmentPrescription(a)).map((e) => ({ name: e.exerciseName, sets: e.sets, order: e.planOrder, id: e.workoutPlanExerciseId }));
  // With nothing marked it knows no more than the server: opened again, it does not undo a finished one.
  const here = phone.find((w) => w.assignmentId === a.id && (!w.parts || trained(w.parts).length > 0));
  if (!here && !a.completed_at) return whole ? { done: 0, of: rows.length } : null;
  const parts = here ? here.parts : finishedParts(a.completion_payload);
  // A finish names every row it was trained by, with its sets: the coach can have saved the day since, and its rows have new numbers.
  const trainedBy = new Map((parts ?? []).flatMap((p): [number, Row][] => (p.of != null && p.asked !== undefined ? [[p.of, { name: p.name, sets: p.asked, order: p.of }]] : [])));
  const plan = here?.began?.length ? here.began : trainedBy.size ? [...trainedBy.values()] : rows;
  return { done: parts ? rowsDone(plan, parts.filter((p) => p.of !== null)) : plan.length, of: plan.length };
}

const count = (n: number): string => (n > 1 ? `${n} workouts` : '');
const setsOf = (parts: readonly Part[]): string => parts.map((p) => `${p.name}:${p.marked}`).sort().join();

export interface KeptAssignments {
  list: ReadonlyArray<ClientWorkoutAssignmentWithPlan>;
  /** What this phone has sent of them since; the kept list can still call one of these open. Null: nobody can say. */
  sentSince: ReadonlyArray<string> | null;
}

export interface MovementReads {
  today: string;
  /** The server's two lists; null: not read yet, or the read failed. */
  assignments: ReadonlyArray<ClientWorkoutAssignmentWithPlan> | null;
  /** The coach's list as this phone keeps it from earlier today, for when `assignments` is null. */
  kept?: KeptAssignments | null;
  history: ReadonlyArray<WorkoutRowLike> | null;
  /** The workout under way on this phone. */
  active: PersistedActiveWorkoutSession | null;
  /** The finished ones the server has not wholly answered for; null: not read. */
  unsent: ReadonlyArray<UnsentCompletion> | null;
}

export function movementsDial({ today, assignments, kept, history, active, unsent }: MovementReads): DialView {
  const unknown: DialView = { value: '—', unit: 'done', sub: '', progress: 0 };
  const list = assignments ?? kept?.list;
  if (!list) return unknown;
  // An open workout has nothing done only when no finish of it can be missing: not one here, and not one sent since the list was kept.
  const nothingMissing = (id: string): boolean => !!unsent && (!!assignments || (!!kept?.sentSince && (process.env.LSB === 'R1' || !kept.sentSince.includes(id))));
  const phone = phoneWork(active, process.env.LSB === 'T1' ? [] : unsent ?? []);
  const planned = list.filter((a) => assignmentDay(a) === today && !a.skipped_at);
  let [done, of] = [0, 0];
  for (const a of planned) {
    const one = movementsOf(a, phone, nothingMissing(a.id));
    if (!one) return unknown;
    done += one.done;
    of += one.of;
  }
  if (of > 0) return { value: `${done} of ${of}`, unit: 'done', sub: count(planned.length), progress: done / of };
  // Nothing planned: the client's own training of today, on this phone and on the server, each workout once.
  if (!history || !unsent) return unknown;
  const here = phone.filter((w) => w.day === today);
  const there = history.filter((r) => r && r.completed !== false && workoutDay(r) === today
    && !here.some((w) => (w.serverId ? w.serverId === r.id : setsOf(trained(w.parts)) === setsOf(savedParts(r.exercises)))));
  if (there.some((r) => !Array.isArray(r.exercises))) return unknown;
  const own = [...here.map((w) => w.parts), ...there.map((r) => savedParts(r.exercises))];
  if (own.length > 0) {
    const n = own.reduce((sum, parts) => sum + trained(parts).length, 0);
    return { value: String(n), unit: 'done', sub: count(own.length), progress: n > 0 ? 1 : 0 };
  }
  const restDay = planned.length === 0 && list.some((a) => !!a.workout_plan);
  return restDay ? { value: 'Rest', unit: 'day', sub: '', progress: 0 } : { value: '0', unit: 'done', sub: '', progress: 0 };
}
