/**
 * LINE-FRAME-M: what the "Line by line" pages know and what they may ask for. `LineEngine` is the one door into
 * ActiveWorkoutScreen: saving, the rest's clock, one completion with its key and the queue on the phone stay there. The
 * readers under it are pure; which set is next and which round it stands in is still answered by supersetRounds alone.
 */
import { readsBW } from '../../../../utils/workout/bodyWeight';
import type { LoggedWorkout } from '../sessionQuality';
import { nextSet, partsOf, roundOf, sessionBlocks } from '../supersetRounds';
import type { SessionExercise, SessionSet } from '../types';
import { lineWords } from './lineWords';

export interface LineEngine {
  /** False until the workout saved on this phone has been read. */
  ready: boolean;
  name: string;
  /** Absent: there is no coach to send it to. A workout of the client's own, or a client who has no coach any more. */
  assignmentId?: string;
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
  enter: (exercise: number, set: number, field: 'weight' | 'reps', value: number) => void;
  /** Done, and not done again. After Done: the rest, or the last page when it was the last set. */
  toggle: (exercise: number, set: number) => void;
  addSet: (exercise: number) => void;
  /** A set, or an exercise with a set that was done, asks first. */
  removeSet: (exercise: number, set: number, removed: () => void) => void;
  remove: (exercise: number) => void;
  move: (exercise: number, direction: -1 | 1) => void;
  /** Opens the list of exercises: to swap this one (on `muscle`, else on all), or to add one. */
  swap: (exercise: number, muscle?: string) => void;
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

/** The progress bar: one part for each exercise, filled by its sets done; the parts of a superset fill together, one share a round. */
export function barParts(exercises: readonly SessionExercise[]): number[] {
  return sessionBlocks(exercises).flatMap((block) => {
    const parts = partsOf(exercises, block);
    if (parts.length < 2) {
      return block.map((i) => (exercises[i].sets.length ? exercises[i].sets.filter((s) => s.completed).length / exercises[i].sets.length : 0));
    }
    const rounds = roundsOf(exercises, block);
    const open = new Set(block.flatMap((i) => exercises[i].sets.flatMap((s, set) => (s.completed ? [] : [roundOf(exercises[i], set)]))));
    return parts.map(() => (rounds.length ? rounds.filter((round) => !open.has(round)).length / rounds.length : 0));
  });
}

/** The block a set stands in, without what was swapped away: two and more are a superset. */
export const pairAt = (exercises: readonly SessionExercise[], at: Cursor): number[] =>
  partsOf(exercises, sessionBlocks(exercises).find((block) => block.includes(at.exercise)));

/**
 * "Set 2 of 3"; in a superset "Round 2 of 3". A set that was swapped in on the way keeps the number of its round, and a round
 * that was done with the exercise before the swap still counts.
 */
export function setLabel(exercises: readonly SessionExercise[], at: Cursor): string {
  const pair = pairAt(exercises, at).length > 1;
  const block = pair ? sessionBlocks(exercises).find((one) => one.includes(at.exercise)) : undefined;
  const of = Math.max(...roundsOf(exercises, block ?? [at.exercise])) + 1;
  return (pair ? lineWords.round : lineWords.set)(roundOf(exercises[at.exercise], at.set) + 1, of);
}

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
