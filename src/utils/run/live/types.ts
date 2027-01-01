/**
 * LIVE-RUN: what the pages know of a run that is being measured, and what they can ask for. No place is in it, on purpose:
 * the way is never kept, sent or written to a log. Only how far, how long and what is missing leave the counting part.
 */
import type { RunClock } from '../runAnswers';

export type LiveState =
  /** Our sentence is on the page; the phone was not asked yet. At a start there is no clock yet (`clock` null). */
  | 'asking'
  /** No honest distance can be had (`refusal` says why). The clock runs alone; How far? is asked at the end. */
  | 'refused'
  /** The clock runs, the first good point is not there yet. `meters` is null and never 0. */
  | 'finding'
  /** The clock runs. Kinds that are not measured (a treadmill) are here too, with `meters` null. */
  | 'running'
  | 'paused'
  /** No good point for a while: the distance stands still, the clock goes on. */
  | 'lost'
  /** Stop was tapped: the numbers are those of that moment and nothing is measured any more. */
  | 'stopped';

/** 'no': not allowed. 'rough': allowed without the exact place. 'off': location is off for the whole phone. 'missing': this app or phone cannot do it. */
export type Refusal = 'no' | 'rough' | 'off' | 'missing';
/** Why miles are missing. 'finding': the first good point came late. 'signal': none for too long. 'closed': the app was closed. 'unmeasured': it was not allowed, or another kind, for a while. */
export type GapReason = 'finding' | 'signal' | 'closed' | 'unmeasured';
/** All seconds of the run whose distance is missing, together, and the reason of the newest. Only there from half a minute on. */
export interface Gap { seconds: number; why: GapReason }

export interface LiveRun {
  state: LiveState;
  /** The name in our list, as in RunAnswers.kind. */
  kind: string;
  /** Null only in 'asking' before the start. Seconds come from it at any moment: clockSeconds(clock). */
  clock: RunClock | null;
  /** Whole seconds without the pauses, at the moment of this snapshot. */
  seconds: number;
  /** Measured so far, in meters. Null: nothing was measured. */
  meters: number | null;
  /** Seconds for one meter over the whole run. Null while it would say nothing true: under half a mile, lost, or with a gap. */
  pace: number | null;
  /** The instant (ms) of the last good point: its day and hour. Null before the first. */
  lastGoodAt: number | null;
  gap: Gap | null;
  refusal: Refusal | null;
  /** 'paused' by itself: half an hour without a way. The clock stands where the way ended. */
  rested: boolean;
  /** The instant (ms) this state began. */
  since: number;
}

export interface LiveRunActions {
  /** Starts at once, or goes to 'asking' when the phone would ask now. Does nothing while a run is there. */
  start(kind: string): Promise<void>;
  /** "Next" in 'asking', "Turn it on" in 'refused': the phone's question, or its settings when it will not ask again. */
  askPhone(): Promise<void>;
  pause(): void;
  /** From 'paused': on again. From 'stopped': Stop is taken back and the phone measures again; the way meanwhile is joined when it was short, else told as missing; a pause stays a pause. */
  resume(): void;
  stop(): void;
  /** At any time. Clock and distance go on. */
  changeKind(kind: string): Promise<void>;
  /** The run is saved or thrown away: measuring ends and everything about it is forgotten. */
  end(): Promise<void>;
}

export interface LiveRunEngine extends LiveRunActions {
  /** Takes up the run this person left on this phone, if there is one. To be called when a page opens. */
  open(userId: string): Promise<void>;
  /** The run now; null when there is none. The same object until something changes. */
  get(): LiveRun | null;
  subscribe(listener: () => void): () => void;
}
