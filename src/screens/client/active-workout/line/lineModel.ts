/**
 * LINE-FRAME-M: what the "Line by line" pages know and what they may ask for. `LineEngine` is the one door into
 * ActiveWorkoutScreen: saving, the rest's clock, one completion with its key and the queue on the phone stay there. The
 * readers under it are pure; which set is next and which round it stands in is still answered by supersetRounds alone.
 */
import { readsBW } from '../../../../utils/workout/bodyWeight';
import type { LoggedWorkout } from '../sessionQuality';
import { nextSet, partsOf, roundOf, sessionBlocks } from '../supersetRounds';
import type { Exercise, SessionExercise, SessionSet } from '../types';
import { lineWords } from './lineWords';

export interface LineEngine {
  /** False until the workout saved on this phone has been read. */
  ready: boolean;
  name: string;
  /** Absent: there is no coach to send it to. A workout of the client's own, or a client who has no coach any more. */
  assignmentId?: string;
  /** "Log it for Monday": what was done on a day that has passed is written down, so no hold is counted. */
  past?: boolean;
  /**
   * FREE-WORKOUT: a workout of the client's own that began empty. Nothing plans it, so no page says how many sets there will be,
   * and a set starts without a number. Absent: a coach's workout, or one of the client's routines.
   */
  free?: {
    /** Puts these in, from this place on, each with one open set. */
    add: (picked: readonly Exercise[], at: number) => void;
    /** What the client typed as its name, and the name it is saved with: that one, else the day and what was trained. */
    given: string;
    name: string;
    rename: (name: string) => void;
    /** True when the server has the routine. */
    saveRoutine: () => Promise<boolean>;
  };
  exercises: SessionExercise[];
  /** sessionBlocks: which exercises belong together. */
  blocks: number[][];
  history: LoggedWorkout[];
  historyState: 'loading' | 'loaded' | 'unavailable';
  /** By exercise id: true reads "10 times", with no pounds. */
  bodyWeight: Record<string, boolean | undefined>;
  /** Sets done, of all in the workout and the coach's that were taken out of it (assignedWork). */
  totals: { done: number; sets: number };
  /** The workout's clock ("24:18"), and its whole minutes as Send saves them. */
  clock: string;
  minutes: number;
  rest: { on: boolean; seconds: number; total: number; add: () => void; end: () => void };
  /** The last page: whether it is open, how far a Send is, and what goes with it. `records` are the recent bests. */
  finished: {
    open: boolean;
    status: 'open' | 'sending' | 'notSent';
    records: Array<{ name: string; weight: number }>;
    effort: number | null;
    note: string;
    setEffort: (effort: number | null) => void;
    setNote: (note: string) => void;
    /** Back to the workout, nothing saved. */
    close: () => void;
  };
  /** The note on the whole workout. */
  notes: string;
  setNotes: (notes: string) => void;
  /** The exercise is known to take a weight, so a set without one asks for it once. */
  needsWeight: (exercise: number) => boolean;
  /** Changes a number of a set; a typed weight goes on to the sets after it. */
  enter: <K extends 'weight' | 'reps' | 'startedWith' | 'typed0'>(exercise: number, set: number, field: K, value: SessionSet[K]) => void;
  /** Done, and not done again. After Done: the rest, or the last page when it was the last set. */
  toggle: (exercise: number, set: number) => void;
  addSet: (exercise: number) => void;
  /** A set, or an exercise with a set that was done, asks first; `removed` when it is gone. */
  removeSet: (exercise: number, set: number, removed: () => void) => void;
  /** Only for an exercise that the coach did not assign: that one is skipped. */
  remove: (exercise: number, removed?: () => void) => void;
  /** Leaves an exercise out, with its sets, and takes it back in. Asks nothing and starts no rest. */
  skip: (exercise: number, on: boolean) => void;
  move: (exercise: number, direction: -1 | 1) => void;
  /** Opens the list of exercises: to swap this one (on `muscle`, else on all), or to add one. `swapped`: where the new one stands. */
  swap: (exercise: number, muscle?: string, swapped?: (exercise: number, id: string) => void) => void;
  add: () => void;
  setNote: (exercise: number, note: string) => void;
  /** Of the whole superset, when it stands in one. */
  setRest: (exercise: number, seconds: number) => void;
  howTo: (exercise: number) => void;
  /** Opens the last page. */
  finish: () => void;
  send: () => void;
  /** Sends exactly what the first Send did. */
  again: () => void;
  /** Asks "Log this workout?" as Back does; after a Send that did not go out it leaves. */
  leave: () => void;
  saveForLater: () => void;
  /** This page is the one on the screen, no other over it. */
  inFront: () => boolean;
}

/** A set of the workout, by its places in the list. */
export interface Cursor { exercise: number; set: number }

/** The numbers a set shows. `quiet`: some of them are last time's, or nobody's. `bw`: body weight, no pounds. */
export interface SetNumbers { weight: number; reps: number; quiet: boolean; bw: boolean; timed: boolean }
/**
 * Last time's numbers stand in for a blank until the set is done; a done set shows what it holds, which is what is saved. A
 * coach's 0 stays 0. The one rule for this page and for the row of today's page (SetLogger).
 */
export function numbersOf(set: SessionSet, last: SessionSet | undefined, bodyWeight = false, timed = false): SetNumbers {
  const ghost = set.completed ? undefined : last;
  const zero = !!set.prescribedZero || (set.completed && last?.weight === 0);
  const weight = set.weight > 0 || zero ? set.weight : ghost?.weight ?? 0;
  const reps = set.reps > 0 ? set.reps : ghost?.reps ?? 0;
  return { weight, reps, timed, quiet: !(set.weight > 0 || zero) || !(set.reps > 0), bw: readsBW(bodyWeight, weight) };
}

/** Nothing says this set's weight: no coach, no last time, nothing typed. The button asks for it once before it says "Done". */
export const asksWeight = (set: SessionSet, last: SessionSet | undefined, needsWeight: boolean, timed = false): boolean =>
  needsWeight && !timed && !set.completed && !set.prescribedZero && !last && set.weight <= 0;

/** The rounds of a superset, from 0, in order. */
const roundsOf = (exercises: readonly SessionExercise[], block: readonly number[]): number[] =>
  [...new Set(block.flatMap((i) => exercises[i].sets.map((_, set) => roundOf(exercises[i], set))))].sort((a, b) => a - b);

/** How many sets of an exercise are done. */
export const doneOf = ({ sets }: SessionExercise): number => sets.filter((s) => s.completed).length;
const share = (exercise: SessionExercise): number => (exercise.sets.length ? doneOf(exercise) / exercise.sets.length : 0);
/** The rounds of a superset, and how many of them have no set left to do. A skipped exercise holds none open. */
export function roundsDone(exercises: readonly SessionExercise[], block: readonly number[]): { done: number; of: number } {
  const taken = block.filter((i) => !exercises[i].skipped);
  const rounds = roundsOf(exercises, taken);
  const open = new Set(taken.flatMap((i) => exercises[i].sets.flatMap((s, set) => (s.completed ? [] : [roundOf(exercises[i], set)]))));
  return { done: rounds.filter((round) => !open.has(round)).length, of: rounds.length };
}

/**
 * The progress bar: one part for each exercise, filled by its sets done; the parts of a superset fill together, one share a
 * round. There is nothing left to do of a skipped exercise, so its part is full, or fills with the superset it stands in; on the
 * `last` page it shows what was done of it.
 */
export function barParts(exercises: readonly SessionExercise[], last = false): number[] {
  return sessionBlocks(exercises).flatMap((block) => {
    const parts = partsOf(exercises, block);
    const alone = parts.length < 2;
    const { done, of } = roundsDone(exercises, block);
    return (alone ? block : parts).map((i) => {
      if (exercises[i].skipped && (last || alone)) return last ? share(exercises[i]) : 1;
      return alone ? share(exercises[i]) : of ? done / of : Number(exercises[i].skipped === true);
    });
  });
}

/** The block a set stands in, without what was swapped away or skipped: two and more are a superset. */
export const pairAt = (exercises: readonly SessionExercise[], at: Cursor): number[] =>
  partsOf(exercises, sessionBlocks(exercises).find((block) => block.includes(at.exercise))).filter((i) => !exercises[i].skipped);

/**
 * "Set 2 of 3"; in a superset "Round 2 of 3". A set that was swapped in on the way keeps the number of its round, and a round
 * that was done with the exercise before the swap still counts.
 */
export function setLabel(exercises: readonly SessionExercise[], at: Cursor, free = false): string {
  if (free) return lineWords.nth(at.set + 1);
  const pair = pairAt(exercises, at).length > 1;
  const block = pair ? sessionBlocks(exercises).find((one) => one.includes(at.exercise))?.filter((i) => !exercises[i].skipped) : undefined;
  const of = Math.max(...roundsOf(exercises, block ?? [at.exercise])) + 1;
  return (pair ? lineWords.round : lineWords.set)(roundOf(exercises[at.exercise], at.set) + 1, of);
}

/** The sets that are done of these exercises. */
export const doneSets = (exercises: readonly SessionExercise[], of: readonly number[]): Cursor[] =>
  of.flatMap((exercise) => exercises[exercise].sets.flatMap((s, set) => (s.completed ? [{ exercise, set }] : [])));

/** The set marked done last; null when none was. */
export function lastDone(exercises: readonly SessionExercise[]): Cursor | null {
  const done = exercises.flatMap(({ sets }, exercise) => sets.flatMap((s, set) => (s.completed ? [{ exercise, set, order: s.doneOrder ?? 0 }] : [])));
  if (!done.length) return null;
  const { exercise, set } = done.reduce((best, one) => (one.order >= best.order ? one : best));
  return { exercise, set };
}

/**
 * The set in front: the one the client picked, while it is still there; else the next to do, looked for from the exercise
 * of the set done last (who began with the fifth goes on with the sixth); with every set done, the one done last.
 */
export function nextAt(exercises: readonly SessionExercise[], picked: Cursor | null = null): Cursor | null {
  if (picked && exercises[picked.exercise]?.sets[picked.set]) return picked;
  const last = lastDone(exercises);
  const next = nextSet(exercises, last?.exercise);
  return next ? { exercise: next.exercise, set: next.set } : last;
}
