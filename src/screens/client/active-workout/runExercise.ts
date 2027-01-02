/**
 * RUN-LOG-M: a run inside a workout of one's own. It is one thing to do, with a time and a way: no sets of 10, nobody is
 * asked for "times" of a run. What the coach planned stays as the coach wrote it, and so does what stands in a superset.
 */
import { canFinish, clockSeconds, isRunning, type RunAnswers } from '../../../utils/run/runAnswers';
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

/** A clock that runs stands still from now on, and what it says is the time. */
function stopped(run: RunAnswers, now: number): RunAnswers {
  if (!run.clock || !isRunning(run)) return run;
  const clock = { ...run.clock, stoppedAt: now };
  return { ...run, clock, seconds: clockSeconds(clock) };
}
/**
 * "Finish workout": a run is kept from its first number on, whatever was not answered yet, and a clock that runs stops here.
 * What the client skipped stays skipped. The same list when no run is waiting.
 */
export function endRuns(exercises: SessionExercise[], now = Date.now()): SessionExercise[] {
  let order = Math.max(0, ...exercises.flatMap((e) => e.sets.map((s) => s.doneOrder ?? 0)));
  const ended = exercises.map((e) => {
    const run = e.run && !e.skipped ? stopped(e.run, now) : undefined;
    if (!run || !canFinish(run) || (run === e.run && e.sets.every((s) => s.completed))) return e;
    return { ...e, run, sets: e.sets.map((s) => (s.completed ? s : { ...s, completed: true, doneOrder: (order += 1) })) };
  });
  return ended.some((e, i) => e !== exercises[i]) ? ended : exercises;
}
