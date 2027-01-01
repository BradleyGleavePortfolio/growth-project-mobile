/**
 * RUN-LOG-M: a run inside a workout of one's own. It is one thing to do, with a time and a way: no sets of 10, nobody is
 * asked for "times" of a run. What the coach planned stays as the coach wrote it, and so does what stands in a superset.
 */
import { numbersText, runKind, unitFor } from '../../../utils/run/runLog';
import type { SessionExercise } from './types';

export function asRun(e: SessionExercise): SessionExercise {
  const kind = runKind(e.exerciseName);
  if (!kind || e.run || e.planOrder !== undefined || e.unit || e.superset !== undefined || e.swappedAway) return e;
  // Of one that was begun with "times" in an app before this, the questions are asked now.
  return { ...e, restSec: 0, run: { kind: kind.exercise }, sets: [{ weight: 0, reps: 0, completed: false }] };
}
/** All of a workout: one that is opened, and one that was left open in an app before this. */
export const withRuns = (exercises: SessionExercise[]): SessionExercise[] => (exercises.some((e) => asRun(e) !== e) ? exercises.map(asRun) : exercises);

/** "3.1 miles, 28 min"; '' before it was run. Undefined: this exercise is no run. */
export function runFacts({ run }: SessionExercise): string | undefined {
  const kind = runKind(run?.kind);
  return run && kind ? numbersText({ seconds: run.seconds ?? null, meters: run.meters ?? null }, unitFor(kind, run.system ?? 'imperial')) : undefined;
}
