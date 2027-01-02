/**
 * RUN-LOG-M: the answers to the questions of one run and which question comes next (they are kept in storage/runDraft until
 * the run is saved). An answer undefined: not asked yet. Null: "I do not know", or "Skip"; it is an answer like any other.
 */
import { instantDay } from '../workout/workoutDay';
import { runKind, type Run, type SavedRun, type UnitSystem } from './runLog';

export type Step = 'kind' | 'when' | 'clock' | 'long' | 'hour' | 'far' | 'felt';
export interface RunClock { startedAt: number; pausedAt?: number | null; pausedMs: number; stoppedAt?: number | null }
export interface RunAnswers {
  /** The exercise of our list. */
  kind?: string;
  /** The clock runs from now; it ended at `endedAt`; or it was before, and its hour is asked for once its length is known. */
  when?: 'now' | 'done' | 'earlier';
  endedAt?: number;
  clock?: RunClock;
  seconds?: number | null;
  hour?: { day: string; began: number | null };
  meters?: number | null;
  felt?: number | null;
  /** Seconds without a distance, as in Run; gone once the person says how far it was. */
  missing?: number;
  /** In a workout: the units the numbers were given in, for the words they are saved with. */
  system?: UnitSystem;
}

/** The clock counts nothing: it is the time since the start, less the pauses, whatever the phone did meanwhile. */
export function clockSeconds({ startedAt, pausedAt, pausedMs, stoppedAt }: RunClock, now = Date.now()): number {
  const until = pausedAt ?? stoppedAt ?? now;
  return Math.max(0, Math.floor((until - startedAt - pausedMs) / 1000));
}
export const paused = (clock: RunClock, now = Date.now()): RunClock => ({ ...clock, pausedAt: clock.pausedAt ?? now });
/** On again after a pause, or after Stop was taken back; the time after a Stop counts, as the run went on. */
export const goesOn = (clock: RunClock, now = Date.now()): RunClock => ({
  startedAt: clock.startedAt, pausedMs: clock.pausedMs + (clock.pausedAt ? Math.max(0, now - clock.pausedAt) : 0),
});
export const isRunning = (a: RunAnswers | null | undefined): boolean => a?.when === 'now' && !!a.clock && !a.clock.stoppedAt;

/** The questions of this run, in their order. How long comes before the hour: so no hour is offered that cannot be true. */
export function stepsOf(a: RunAnswers): Step[] {
  const far: Step[] = a.kind && runKind(a.kind)?.way === null ? [] : ['far'];
  const first: Step[] = a.when === 'now' ? ['clock'] : a.when === 'earlier' ? ['long', 'hour'] : ['long'];
  return ['kind', 'when', ...first, ...far, 'felt'];
}
export function answered(a: RunAnswers, step: Step): boolean {
  if (step === 'clock') return !!a.clock?.stoppedAt;
  if (step === 'long') return a.seconds !== undefined;
  if (step === 'far') return a.meters !== undefined;
  return a[step] !== undefined;
}
/** The first question without an answer; null when the run is whole. */
export const nextStep = (a: RunAnswers): Step | null => stepsOf(a).find((step) => !answered(a, step)) ?? null;
/** From the first number on there is a run to keep: "Finish" stands where the cross stood. */
export const canFinish = (a: RunAnswers): boolean => !!a.seconds || !!a.meters;

/** The instant it began, as far as the answers tell. */
export function beganOf(a: RunAnswers): number | null {
  if (a.when === 'now') return a.clock?.startedAt ?? null;
  if (a.when === 'done') return a.endedAt && a.seconds ? a.endedAt - a.seconds * 1000 : null;
  return a.hour?.began ?? null;
}
/** What one of the three answers to "When?" makes of the rest: the clock starts at the tap, a run that is over ended at it. */
export function whenAnswer(when: NonNullable<RunAnswers['when']>, now = Date.now()): Partial<RunAnswers> {
  const none = { clock: undefined, endedAt: undefined, hour: undefined };
  if (when === 'now') return { ...none, when, seconds: undefined, clock: { startedAt: now, pausedMs: 0 } };
  return { ...none, when, endedAt: when === 'done' ? now : undefined };
}
/** An hour that a longer run has made impossible is asked for again. */
export function withAnswer(a: RunAnswers, patch: Partial<RunAnswers>, now = Date.now()): RunAnswers {
  const next = { ...a, ...patch };
  if ('meters' in patch && patch.meters !== a.meters) delete next.missing;
  const began = next.hour?.began;
  if (began && began + (next.seconds ?? 0) * 1000 > now) delete next.hour;
  if (next.kind !== a.kind && runKind(next.kind)?.way === null) delete next.meters;
  return next;
}

export function runOf(a: RunAnswers, words = '', now = Date.now()): Run | null {
  const kind = runKind(a.kind);
  if (!kind) return null;
  const began = beganOf(a);
  const day = a.when === 'earlier' && a.hour ? a.hour.day : instantDay(began ?? a.endedAt ?? now);
  return { kind, began, day, seconds: a.seconds ?? null, meters: a.meters ?? null, felt: a.felt ?? null, ...(a.missing ? { missing: a.missing } : {}), words };
}
/** The answers once the run is saved: what was not asked by then was left out. To add or change one part asks for no other. */
export const leftOut = (a: RunAnswers, { day, began, seconds, meters, felt }: Run): RunAnswers => ({
  ...a, seconds, meters, felt, ...(a.when === 'earlier' ? { hour: { day, began } } : {}),
});
/** A saved run as the answers that made it, to change one of them. */
export const answersOf = (run: Run | SavedRun): RunAnswers => ({
  kind: run.kind.exercise, when: 'earlier', seconds: run.seconds, hour: { day: run.day, began: run.began }, meters: run.meters, felt: run.felt, missing: run.missing,
});
